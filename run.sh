#!/usr/bin/env bash
# Campus Crush - start everything for local development on macOS/Linux.
# Usage: ./run.sh

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="${ROOT_DIR}/backend"
FRONTEND_DIR="${ROOT_DIR}/frontend"
COMPOSE_FILE="${BACKEND_DIR}/docker-compose.yml"
ENV_FILE="${BACKEND_DIR}/.env"

step() { echo -e "\033[36m[*] $1\033[0m"; }
note() { echo -e "\033[90m    $1\033[0m"; }
fail() { echo -e "\n\033[31m[x] $1\033[0m"; [ -n "${2:-}" ] && echo -e "\033[33m    $2\033[0m"; exit 1; }

echo -e "\033[36m==========================================================\033[0m"
echo -e "\033[36m                 CAMPUS CRUSH - LOCAL DEV                 \033[0m"
echo -e "\033[36m==========================================================\033[0m"

# 1. Check requirements
command -v docker >/dev/null 2>&1 || fail "Docker is not installed." "Install Docker Desktop: https://www.docker.com/products/docker-desktop/"
command -v uv >/dev/null 2>&1 || fail "'uv' is not on PATH." "Install uv (https://docs.astral.sh/uv/), then run this again."
command -v node >/dev/null 2>&1 || fail "node was not found." "Install Node.js 20.19 or newer."
command -v npm >/dev/null 2>&1 || fail "npm was not found." "Install Node.js 20.19 or newer."

# 2. Python environment
PYTHON_BIN="${BACKEND_DIR}/.venv/bin/python"
if [ ! -f "${PYTHON_BIN}" ]; then
    step "Creating the Python environment (uv sync)"
    uv sync --frozen --directory "${BACKEND_DIR}"
fi

# 3. Backend .env configuration
if [ ! -f "${ENV_FILE}" ]; then
    step "Writing backend/.env for local development"
    "${PYTHON_BIN}" -c "
import re, secrets
from pathlib import Path
b = Path(r'${BACKEND_DIR}')
t = (b / '.env.example').read_text(encoding='utf-8')
t = re.sub(r'^AUTH_SECRET=.*$', 'AUTH_SECRET=' + secrets.token_urlsafe(48), t, flags=re.M)
t = re.sub(r'^FIELD_ENCRYPTION_KEYS=.*$', 'FIELD_ENCRYPTION_KEYS=k1:' + secrets.token_urlsafe(40), t, flags=re.M)
t = re.sub(r'^(RAZORPAY_[A-Z_]+=)\s*$', r'# \1', t, flags=re.M)
(b / '.env').write_text(t, encoding='utf-8')
"
fi

# 4. Check Docker daemon
if ! docker info >/dev/null 2>&1; then
    step "Attempting to start Docker Desktop"
    if [ "$(uname)" = "Darwin" ]; then
        open -a Docker >/dev/null 2>&1 || true
    fi
    note "Waiting for Docker engine to be ready..."
    ready=0
    for i in $(seq 1 60); do
        if docker info >/dev/null 2>&1; then ready=1; break; fi
        sleep 2
    done
    if [ "$ready" -ne 1 ]; then
        fail "Docker daemon is not responding." "Please make sure Docker Desktop is running."
    fi
fi

step "Starting PostgreSQL, Valkey, Mailpit and RustFS (S3 store)"
docker compose -f "${COMPOSE_FILE}" up -d

note "Waiting for PostgreSQL to accept connections..."
pg_ready=0
for i in $(seq 1 60); do
    state="$(docker inspect -f '{{.State.Health.Status}}' campus-crush-postgres 2>/dev/null || docker inspect -f '{{.State.Health.Status}}' campus-crush-postgres-1 2>/dev/null || true)"
    if [ "$state" = "healthy" ]; then pg_ready=1; break; fi
    sleep 1
done
if [ "$pg_ready" -ne 1 ]; then
    fail "PostgreSQL did not become healthy." "Check: docker compose -f backend/docker-compose.yml logs postgres"
fi

# 5. Database migrations and bucket setup
step "Applying database migrations"
(cd "${BACKEND_DIR}" && "${BACKEND_DIR}/.venv/bin/alembic" upgrade head)

step "Making sure the photo bucket exists"
(cd "${BACKEND_DIR}" && "${PYTHON_BIN}" -m app.cli media setup-local-bucket)

# 6. Frontend dependencies
if [ ! -d "${FRONTEND_DIR}/node_modules" ]; then
    step "Installing frontend dependencies (npm install)"
    (cd "${FRONTEND_DIR}" && npm install)
fi

echo ""
echo -e "\033[90m----------------------------------------------------------\033[0m"
echo -e "\033[36m  Web app:      http://localhost:5173\033[0m"
echo -e "\033[32m  API:          http://127.0.0.1:8000   (docs: /docs)\033[0m"
echo -e "\033[35m  Sign-in mail: http://localhost:8025   (codes arrive here)\033[0m"
echo -e "\033[33m  S3 console:   http://localhost:9001\033[0m"
echo -e "\033[90m----------------------------------------------------------\033[0m"
echo -e "\033[90m  Press Ctrl+C to stop both backend and frontend servers.\033[0m"
echo ""

cleanup() {
    echo ""
    note "Stopping dev servers..."
    kill 0 2>/dev/null || true
    exit 0
}
trap cleanup SIGINT SIGTERM EXIT

# Start API in background
step "Starting FastAPI backend on :8000"
(cd "${BACKEND_DIR}" && "${PYTHON_BIN}" -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload) &

# Start Frontend in foreground
step "Starting Vite frontend on :5173"
(cd "${FRONTEND_DIR}" && npm run dev) &

wait
