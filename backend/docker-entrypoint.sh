#!/bin/sh
set -e

echo "[*] Waiting for PostgreSQL database to be ready..."
attempt=0
until python -c 'import os, socket; from urllib.parse import urlsplit; url = urlsplit(os.environ["DATABASE_URL"]); socket.create_connection((url.hostname or "localhost", url.port or 5432), timeout=2).close()' 2>/dev/null; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    echo "[!] PostgreSQL did not become reachable after 60 seconds." >&2
    exit 1
  fi
  echo "[-] Database not ready yet, sleeping 1s..."
  sleep 1
done

echo "[*] PostgreSQL is reachable. Running Alembic migrations..."
python -m alembic upgrade head

# Creating and configuring the bucket is a local-development convenience, and
# `app.cli media setup-local-bucket` refuses to run anywhere else. A deployed
# environment may also set MEDIA_S3_ENDPOINT_URL — Cloudflare R2 is reached
# that way — where the bucket already exists and is not ours to reconfigure.
case "${APP_ENV:-}" in
  local | test) local_object_store="${MEDIA_S3_ENDPOINT_URL:-}" ;;
  *) local_object_store="" ;;
esac

if [ -n "$local_object_store" ]; then
  echo "[*] Waiting for local object storage to be ready..."
  attempt=0
  until python -c 'import os, socket; from urllib.parse import urlsplit; url = urlsplit(os.environ["MEDIA_S3_ENDPOINT_URL"]); socket.create_connection((url.hostname or "localhost", url.port or (443 if url.scheme == "https" else 80)), timeout=2).close()' 2>/dev/null; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 60 ]; then
      echo "[!] Local object storage did not become reachable after 60 seconds." >&2
      exit 1
    fi
    echo "[-] Object storage not ready yet, sleeping 1s..."
    sleep 1
  done

  echo "[*] Configuring the local media bucket..."
  attempt=0
  until python -m app.cli media setup-local-bucket; do
    attempt=$((attempt + 1))
    if [ "$attempt" -ge 10 ]; then
      echo "[!] Could not configure the local media bucket after 10 attempts." >&2
      exit 1
    fi
    echo "[-] Local media bucket setup failed, retrying in 2s..."
    sleep 2
  done
fi

echo "[*] Starting API server..."
exec "$@"
