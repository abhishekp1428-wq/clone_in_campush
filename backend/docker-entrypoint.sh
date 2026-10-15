#!/bin/sh
set -e

echo "[*] Waiting for PostgreSQL database to be ready..."
until python -c "import socket; s = socket.socket(socket.AF_INET, socket.SOCK_STREAM); s.connect(('postgres', 5432)); s.close()" 2>/dev/null; do
  echo "[-] Database not ready yet, sleeping 1s..."
  sleep 1
done

echo "[*] PostgreSQL is reachable. Running Alembic migrations..."
python -m alembic upgrade head || echo "[!] Warning: Migration attempt encountered an issue or already up-to-date."

echo "[*] Starting API server..."
exec "$@"
