import os
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from unittest.mock import patch

from fastapi.testclient import TestClient

import automatic
import db
import jobs


class AutomaticInspectionTests(unittest.TestCase):
    def setUp(self):
        temporary_dir = self.enterContext(TemporaryDirectory())
        self.enterContext(patch.object(db, "DB_FILE", str(Path(temporary_dir) / "test.db")))
        self.enterContext(patch.dict(os.environ, {
            "API_KEY": "fake",
            "GOOGLE_SHEET_ID": "test-sheet",
            "GOOGLE_SERVICE_ACCOUNT_FILE": "fake.json",
        }))
        db.init_db()
        with closing(db.get_db()) as con:
            for round_id, hour in [("first", 11), ("second", 12)]:
                started = f"2026-11-25T{hour}:00:00"
                con.execute(
                    """INSERT INTO sessions (session_id, inspection_date, started_at, status, created_at)
                       VALUES (?, '2026-11-25', ?, 'DRAFT', ?)""",
                    (round_id, started, started),
                )
                con.execute("INSERT INTO tables VALUES (?, 'A-01', 'A', 1)", (round_id,))
            con.commit()
        self.rows = [
            ["타임스탬프", "본인 모둠", "본인 자리", "사진"],
            ["2026. 11. 25 오전 11:30:00", "A", "1", "https://drive.google.com/open?id=old_photo_id"],
            ["2026. 11. 25 오후 1:00:00", "A", "1", "https://drive.google.com/open?id=first_photo_id"],
        ]
        self.read_sheet = self.enterContext(patch.object(jobs.google_api, "read_sheet", return_value=self.rows))
        self.enterContext(patch.object(jobs.google_api, "file_meta", return_value={"mimeType": "image/jpeg"}))
        self.download = self.enterContext(patch.object(jobs.google_api, "download", return_value=b"photo"))
        self.analyze = self.enterContext(patch.object(jobs.ai, "analyze", return_value=jobs.ai.AIResult(
            table_id="A-01", image_quality="GOOD", violations=[], reason="정상", confidence=0.95,
        )))

    def test_sync_only_newest_round_and_process_new_photo_once(self):
        automatic.run_cycle()
        automatic.run_cycle()
        self.download.assert_called_once_with("first_photo_id")
        self.analyze.assert_called_once()
        self.rows.extend([
            ["2026. 11. 25 오후 1:15:00", "A", "1", "https://drive.google.com/open?id=first_photo_id"],
        ])
        automatic.run_cycle()
        self.analyze.assert_called_once()

        self.rows.append(["2026. 11. 25 오후 1:20:00", "A", "1", "https://drive.google.com/open?id=new_photo_id"])
        self.analyze.side_effect = RuntimeError("test error")
        automatic.run_cycle()
        automatic.run_cycle()
        self.assertEqual(self.analyze.call_count, 2)
        self.download.assert_called_with("new_photo_id")

        with closing(db.get_db()) as con:
            submissions = con.execute("SELECT session_id, drive_file_id, validation_status FROM submissions ORDER BY rowid").fetchall()
            self.assertEqual([tuple(row) for row in submissions], [
                ("second", "first_photo_id", "SUPERSEDED"),
                ("second", "first_photo_id", "SUPERSEDED"),
                ("second", "new_photo_id", "VALID"),
            ])
            results = con.execute("SELECT status FROM results ORDER BY version").fetchall()
            self.assertEqual([row["status"] for row in results], ["PASS", "ERROR"])
            con.execute("UPDATE sessions SET status='CLOSED' WHERE session_id='second'")
            con.commit()

        self.read_sheet.reset_mock()
        automatic.run_cycle()
        self.read_sheet.assert_not_called()

    def test_skips_cycle_while_a_manual_job_holds_lock(self):
        with jobs.job_lock:
            automatic.run_cycle()
        self.read_sheet.assert_not_called()

    def test_server_start_processes_submissions_without_browser(self):
        from main import app

        completed = Event()
        run_cycle = automatic.run_cycle

        def signal_after_cycle():
            run_cycle()
            completed.set()

        with patch.object(automatic, "run_cycle", side_effect=signal_after_cycle), TestClient(app) as client:
            self.assertTrue(completed.wait(5))
            response = client.get("/api/v1/sessions/second/tables/A-01")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["final_result"]["status"], "PASS")

    def test_new_photo_hides_previous_results_until_analysis_finishes(self):
        from main import table_detail

        automatic.run_cycle()
        self.rows.append(["2026. 11. 25 오후 2:00:00", "A", "1", "https://drive.google.com/open?id=new_photo_id"])

        def inspect_while_pending(*args):
            detail = table_detail("second", "A-01")
            self.assertEqual(detail["final_result"]["status"], "PENDING")
            self.assertIsNone(detail["ai_result"])
            self.assertEqual(detail["history_summary"]["version_count"], 1)
            return self.analyze.return_value

        self.analyze.side_effect = inspect_while_pending
        automatic.run_cycle()
        self.assertEqual(table_detail("second", "A-01")["final_result"]["result_version"], 2)
        self.assertEqual(table_detail("second", "A-01")["final_result"]["status"], "PASS")

    def test_auto_detects_missing_table_id_from_photo(self):
        self.rows.append(["2026. 11. 25 오후 2:30:00", "", "", "https://drive.google.com/open?id=unlabeled_photo"])
        with patch.object(jobs.ai, "detect_table_id", return_value="A-01") as detect_mock:
            automatic.run_cycle()
            detect_mock.assert_called_once()
        with closing(db.get_db()) as con:
            row = con.execute(
                "SELECT table_id, zone_id, validation_status FROM submissions WHERE drive_file_id='unlabeled_photo'"
            ).fetchone()
            self.assertEqual(tuple(row), ("A-01", "A", "VALID"))

    def test_qr_links_and_live_photo_test_endpoint(self):
        from main import app

        sample_result = jobs.ai.AIResult(
            table_id="A-01",
            image_quality="GOOD",
            violations=[
                jobs.ai.Violation(type="UNAPPROVED_ITEM", label="허용되지 않은 물품", count=1, item_name="생수병", location="우측 상단")
            ],
            reason="우측 상단에 허용되지 않은 물품(생수병)이 놓여 있습니다.",
            confidence=0.92,
            detected_table_id="A-01",
        )
        with patch.object(jobs.ai, "analyze", return_value=sample_result), patch.object(automatic, "run_cycle"):
            with TestClient(app) as client:
                qr_resp = client.get("/api/v1/sessions/second/qr-links")
                self.assertEqual(qr_resp.status_code, 200)
                qr_data = qr_resp.json()
                self.assertEqual(qr_data["items"][0]["table_id"], "A-01")
                self.assertIn("usp=pp_url", qr_data["items"][0]["prefill_url"])

                test_resp = client.post(
                    "/api/v1/ai/test-photo",
                    files={"file": ("desk.jpg", b"fake-jpeg-bytes", "image/jpeg")},
                    data={"table_id": "A-01"},
                )
                self.assertEqual(test_resp.status_code, 200)
                body = test_resp.json()
                self.assertEqual(body["status"], "FAIL")
                self.assertEqual(body["detected_table_id"], "A-01")
                self.assertEqual(body["violations"][0]["item_name"], "생수병")
                self.assertEqual(body["violations"][0]["location"], "우측 상단")


if __name__ == "__main__":
    unittest.main()
