#!/usr/bin/env bash
# Lawn Buddies AI Lead Engine - one-time setup for macOS / Linux.
# Free and local only: Python packages, npm packages and Ollama models. No paid services, no API keys.
#   bash scripts/setup.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
step() { printf '\n\033[32m==> %s\033[0m\n' "$1"; }

step "Checking prerequisites"
PY="${PYTHON:-python3}"
command -v "$PY" >/dev/null || { echo "Python 3.11+ is required"; exit 1; }
"$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' || { echo "Python 3.11+ is required"; exit 1; }
command -v node >/dev/null || { echo "Node.js 20+ is required"; exit 1; }
HAVE_OLLAMA=1
command -v ollama >/dev/null || { HAVE_OLLAMA=0; echo "WARNING: Ollama not found. Install it free from https://ollama.com/download and re-run."; }

step "Creating .env with generated secrets (kept local, never committed)"
if [ ! -f .env ]; then
  JWT=$("$PY" -c 'import secrets; print(secrets.token_urlsafe(48))')
  PW=$("$PY" -c 'import secrets; print(secrets.token_urlsafe(12)[:16])')
  sed -e "s|^JWT_SECRET=.*|JWT_SECRET=$JWT|" -e "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$PW|" .env.example > .env
  chmod 600 .env
  echo "Created .env. Demo admin: admin@example.com / $PW  (also stored in .env)"
else
  echo ".env already exists - keeping it."
fi

step "Backend: virtual environment and pinned dependencies"
cd backend
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt

step "Database and demo admin"
.venv/bin/python -m scripts.manage init-db
.venv/bin/python -m scripts.manage create-admin --email admin@example.com --name "Demo Admin"
cd "$ROOT"

step "Frontend: npm dependencies and production build"
cd frontend
npm ci --no-audit --no-fund
npm run build
cd "$ROOT"

if [ "$HAVE_OLLAMA" = 1 ]; then
  step "Local AI models (free, downloaded once by Ollama: ~4.7 GB + ~1.9 GB + ~0.3 GB)"
  ollama pull qwen2.5:7b
  ollama pull nomic-embed-text
  [ "${SKIP_FALLBACK_MODEL:-0}" = 1 ] || ollama pull qwen2.5:3b
  step "Knowledge base vector index"
  (cd backend && .venv/bin/python -m scripts.manage build-index)
else
  echo "Skipped model download and knowledge index (no Ollama). Re-run after installing Ollama."
fi

step "Done. Start the app with:  bash scripts/start.sh"
