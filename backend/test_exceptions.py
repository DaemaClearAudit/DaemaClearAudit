import os
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient
from google.genai import errors

import ai
import db
import main


def server_error():
    return errors.ServerError(503, {"error": {"message": "unavailable"}})


class RetryTests(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.object(ai.time, "sleep"))

    def test_retries_transient_error_then_succeeds(self):
        client = MagicMock()
        client.models.generate_content.side_effect = [server_error(), "ok"]
        self.assertEqual(ai.generate_with_retry(client, model="m"), "ok")
        self.assertEqual(client.models.generate_content.call_count, 2)

    def test_gives_up_after_three_attempts(self):
        client = MagicMock()
        client.models.generate_content.side_effect = server_error()
        with self.assertRaises(errors.ServerError):
            ai.generate_with_retry(client, model="m")
        self.assertEqual(client.models.generate_content.call_count, 3)

    def test_does_not_retry_bad_request(self):
        client = MagicMock()
        client.models.generate_content.side_effect = errors.ClientError(400, {"error": {"message": "bad"}})
        with self.assertRaises(errors.ClientError):
            ai.generate_with_retry(client, model="m")
        self.assertEqual(client.models.generate_content.call_count, 1)


class ApiExceptionTests(unittest.TestCase):
    def setUp(self):
        temporary_dir = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(db, "DB_FILE", str(Path(temporary_dir) / "test.db")))
        self.enterContext(patch.dict(os.environ, {"API_KEY": "fake"}))
        db.init_db()
        with closing(db.get_db()) as con:
            for session_id, status in [("open", "COLLECTING"), ("closed", "CLOSED")]:
                con.execute(
                    """INSERT INTO sessions (session_id, inspection_date, status, created_at)
                       VALUES (?, '2026-12-31', ?, '2026-12-31T09:00:00')""",
                    (session_id, status),
                )
                con.execute("INSERT INTO tables VALUES (?, 'A-01', 'A', 1)", (session_id,))
            con.commit()
        self.client = TestClient(main.app)

    def test_rejects_zero_zone_count(self):
        res = self.client.post("/api/v1/sessions", json={"inspection_date": "2026-12-31", "zone_count": 0})
        self.assertEqual(res.status_code, 422)

    def test_manual_result_blocked_on_closed_session(self):
        res = self.client.patch(
            "/api/v1/sessions/closed/tables/A-01/result", json={"status": "PASS", "reason": "확인"}
        )
        self.assertEqual(res.status_code, 409)

    def test_manual_result_allowed_on_open_session(self):
        res = self.client.patch(
            "/api/v1/sessions/open/tables/A-01/result", json={"status": "PASS", "reason": "확인"}
        )
        self.assertEqual(res.status_code, 200)

    def test_reset_blocked_on_closed_session(self):
        res = self.client.post("/api/v1/sessions/closed/tables/A-01/reset")
        self.assertEqual(res.status_code, 409)

    def test_photo_test_rejects_non_image(self):
        res = self.client.post("/api/v1/ai/test-photo", files={"file": ("a.txt", b"hello", "text/plain")})
        self.assertEqual(res.status_code, 415)

    def test_photo_test_rejects_large_file(self):
        big = b"0" * (main.MAX_UPLOAD_BYTES + 1)
        res = self.client.post("/api/v1/ai/test-photo", files={"file": ("a.jpg", big, "image/jpeg")})
        self.assertEqual(res.status_code, 413)

    def test_photo_test_hides_internal_error(self):
        with patch.object(main.ai, "analyze", side_effect=RuntimeError("secret internal detail")):
            res = self.client.post("/api/v1/ai/test-photo", files={"file": ("a.jpg", b"img", "image/jpeg")})
        self.assertEqual(res.status_code, 502)
        self.assertNotIn("secret internal detail", res.json()["detail"])


if __name__ == "__main__":
    unittest.main()
