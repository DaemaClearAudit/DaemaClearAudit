#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

echo "=== ClassClean (DaemaClearAudit) 설명회 시연 서버 시작 ==="
if [ ! -f "$ROOT/backend/.env" ]; then
  echo "[안내] backend/.env가 없어 로컬 시연 DB 모드로 시작합니다."
  echo "      (실시간 Gemini 테스트/시트 연동을 쓰려면 backend/.env.example을 복사해 API_KEY를 입력하세요.)"
fi

"$ROOT/backend/.venv/bin/python" "$ROOT/backend/seed_demo.py"

(
  cd "$ROOT/backend"
  exec .venv/bin/uvicorn main:app --host 127.0.0.1 --port 8000
) &
BACK_PID=$!

(
  cd "$ROOT/frontend"
  exec npm run dev -- --host 127.0.0.1 --port 5173
) &
FRONT_PID=$!

cleanup() {
  echo ""
  echo "시연 서버를 종료합니다..."
  kill "$BACK_PID" "$FRONT_PID" 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo ""
echo "  ▶ 프론트엔드 대시보드 : http://127.0.0.1:5173"
echo "  ▶ 백엔드 API 문서    : http://127.0.0.1:8000/docs"
echo "  ▶ 설명회 PPT         : $ROOT/DaemaClearAudit_Showcase.html"
echo "  (종료하려면 Ctrl+C를 누르세요)"
echo ""

wait
