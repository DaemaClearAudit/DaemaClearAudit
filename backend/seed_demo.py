#!/usr/bin/env python3
"""Seeds a realistic showcase session into backend/data.db when empty (or with --reset)."""
import json
import sys
from contextlib import closing

import db
import jobs


DEMO_TABLES = [
    ("A-01", "A", "FAIL", 0.94, "GOOD", "우측 상단에 허용되지 않은 물품(생수병)과 휴지 조각이 남아 있습니다.", [
        {"type": "UNAPPROVED_ITEM", "label": "허용되지 않은 물품", "count": 1, "item_name": "생수병", "location": "우측 상단"},
        {"type": "TISSUE", "label": "휴지", "count": 2, "item_name": "구겨진 휴지", "location": "중앙"},
    ]),
    ("A-02", "A", "PASS", 0.97, "GOOD", "허용 물품(노트북, 무선 마우스) 외 불량 항목이 없어 깨끗합니다.", []),
    ("A-03", "A", "REVIEW", 0.62, "PARTIAL", "책상 우측 가장자리가 일부 가려져 있어 관리자 직접 확인이 필요합니다.", []),
    ("A-04", "A", "PASS", 0.96, "GOOD", "테이블 상판이 정돈되어 있으며 오염이나 미허용 물품이 없습니다.", []),
    ("B-01", "B", "PASS", 0.95, "GOOD", "노트북과 유선 이어폰만 놓여 있어 정상 통과입니다.", []),
    ("B-02", "B", "FAIL", 0.91, "GOOD", "중앙에 음료 얼룩과 허용되지 않은 필기구(필통)가 감지되었습니다.", [
        {"type": "DRINK_STAIN", "label": "음료 얼룩", "count": 1, "item_name": "커피 자국", "location": "중앙"},
        {"type": "UNAPPROVED_ITEM", "label": "허용되지 않은 물품", "count": 1, "item_name": "필통", "location": "좌측 하단"},
    ]),
    ("B-03", "B", "PASS", 0.98, "GOOD", "테이블 상판 전체가 깨끗하게 정리되어 있습니다.", []),
    ("B-04", "B", "PENDING", None, None, None, []),
    ("C-01", "C", "PASS", 0.94, "GOOD", "허용 물품 외 쓰레기나 개인 소지품이 보이지 않습니다.", []),
    ("C-02", "C", "FAIL", 0.89, "GOOD", "좌측 상단에 빈 캔과 투명 비닐 쓰레기가 남아 있습니다.", [
        {"type": "CAN", "label": "캔", "count": 1, "item_name": "음료 캔", "location": "좌측 상단"},
        {"type": "VINYL", "label": "비닐", "count": 1, "item_name": "과자 봉지 비닐", "location": "좌측 상단"},
    ]),
    ("C-03", "C", "REVIEW", 0.58, "BLURRY", "사진 초점이 흐려 좌측 물체 종류를 확신할 수 없어 검토가 필요합니다.", []),
    ("C-04", "C", "PASS", 0.95, "GOOD", "깨끗한 상태입니다.", []),
    ("D-01", "D", "PASS", 0.96, "GOOD", "노트북만 놓여 있으며 테이블 상판이 깨끗합니다.", []),
    ("D-02", "D", "REVIEW", 0.65, "GOOD", "우측 끝에 놓인 작은 물체가 무선 이어폰 케이스인지 충전기인지 불분명합니다.", []),
    ("D-03", "D", "PASS", 0.93, "GOOD", "테이블 상판에 불량 항목이 없습니다.", []),
    ("D-04", "D", "PENDING", None, None, None, []),
]


def seed(reset: bool = False):
    db.init_db()
    with closing(db.get_db()) as con:
        existing = con.execute("SELECT COUNT(*) FROM sessions").fetchone()[0]
        if existing > 0 and not reset:
            print(f"[seed_demo] 기존 회차 {existing}개가 있어 시드를 건너뜁니다. (초기화: --reset)")
            return

        if reset:
            for tbl in ("results", "submissions", "tables", "jobs", "sessions"):
                con.execute(f"DELETE FROM {tbl}")

        session_id = "sess_20261224_001"
        now_str = db.now()
        con.execute(
            """INSERT INTO sessions (
                session_id, inspection_date, started_at, status,
                expected_table_count, zone_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (session_id, "2026-12-24", now_str, "COLLECTING", 16, 4, now_str, now_str),
        )

        for idx, (tid, zone, status, conf, quality, reason, violations) in enumerate(DEMO_TABLES, start=1):
            con.execute("INSERT INTO tables VALUES (?, ?, ?, ?)", (session_id, tid, zone, idx))
            if status != "PENDING":
                ai_payload = {
                    "table_id": tid,
                    "image_quality": quality,
                    "violations": violations,
                    "reason": reason,
                    "confidence": conf,
                    "detected_table_id": tid,
                }
                jobs.save_result(
                    con,
                    session_id,
                    tid,
                    source="AI",
                    status=status,
                    reason=reason,
                    updated_by="AI",
                    confidence=conf,
                    ai_json=json.dumps(ai_payload, ensure_ascii=False),
                    model="gemini-3.5-flash-lite",
                )
        con.commit()
        print(f"[seed_demo] 설명회 시연용 회차({session_id}, 16개 테이블)를 생성했습니다.")


if __name__ == "__main__":
    seed(reset="--reset" in sys.argv)
