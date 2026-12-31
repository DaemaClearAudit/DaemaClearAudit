import asyncio
import logging
import os
from contextlib import closing
from datetime import datetime

import jobs
from db import get_db

INTERVAL_SECONDS = 30
logger = logging.getLogger(__name__)


def run_cycle():
    if not os.getenv("API_KEY") or not os.getenv("GOOGLE_SERVICE_ACCOUNT_FILE"):
        return

    with closing(get_db()) as con:
        sessions = con.execute(
            "SELECT * FROM sessions ORDER BY created_at DESC, session_id DESC"
        ).fetchall()

    seen_sheets = set()
    for session in sessions:
        sheet_id = session["sheet_id"] or os.getenv("GOOGLE_SHEET_ID")
        if not sheet_id or sheet_id in seen_sheets:
            continue
        seen_sheets.add(sheet_id)
        if session["status"] == "CLOSED":
            continue

        if jobs.job_lock.acquire(blocking=False):
            try:
                sync_and_process(session, sheet_id)
            finally:
                jobs.job_lock.release()


def sync_and_process(session, sheet_id):
    session_id = session["session_id"]
    drive_folder = session["drive_folder_id"] or os.getenv("GOOGLE_DRIVE_FOLDER_ID")
    since = jobs.sheet_datetime(session["started_at"] or session["created_at"])
    if since is None:
        since = datetime.fromisoformat(session["inspection_date"])
    since = since.replace(microsecond=0)

    with closing(get_db()) as con:
        sync_job = jobs.create_job(con, "SYNC", session_id, 0, {"automatic": True})
        con.commit()
    sync_job_id = sync_job["job_id"]
    jobs.run_sync(sync_job_id, session_id, sheet_id, drive_folder, False, since=since, auto_resolve=True)

    with closing(get_db()) as con:
        sync_status = con.execute("SELECT status FROM jobs WHERE job_id=?", (sync_job_id,)).fetchone()
        if sync_status["status"] != "SUCCEEDED":
            logger.warning("자동 Google 시트 동기화 실패: %s", sync_job_id)
            return
        latest = jobs.get_latest_results(con, session_id)
        valid = con.execute(
            """SELECT table_id, submission_id, drive_file_id FROM submissions
               WHERE session_id=? AND validation_status='VALID'""",
            (session_id,),
        )
        targets = [
            row["table_id"] for row in valid
            if not jobs.matches_submission(latest.get(row["table_id"]), row)
        ]
        if not targets:
            return
        job = jobs.create_job(con, "AI_ANALYSIS", session_id, len(targets), {"automatic": True})
        con.commit()

    jobs.run_process(job["job_id"], session_id, targets, automatic=True)


async def poll_forms():
    while True:
        try:
            await asyncio.to_thread(run_cycle)
        except Exception:
            logger.exception("자동 제출 처리 중 오류가 발생했습니다.")
        await asyncio.sleep(INTERVAL_SECONDS)
