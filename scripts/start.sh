#!/usr/bin/env bash
# Starts the backend (127.0.0.1:8000) and frontend (127.0.0.1:3000). Ctrl+C stops both. Localhost only.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! curl -sf -m 3 http://127.0.0.1:11434/api/version >/dev/null; then
  if command -v ollama >/dev/null; then echo "Starting Ollama..."; (ollama serve >/dev/null 2>&1 &); sleep 2
  else echo "WARNING: Ollama is not running; leads will queue and AI pages will show it as unavailable."; fi
fi

(cd "$ROOT/backend" && .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000) &
BACK=$!
trap 'kill $BACK 2>/dev/null' EXIT INT TERM
echo "Backend:  http://127.0.0.1:8000/docs"
echo "Frontend: http://127.0.0.1:3000  (sign in with ADMIN_EMAIL / ADMIN_PASSWORD from .env)"
cd "$ROOT/frontend" && npx next start -H 127.0.0.1 -p 3000
