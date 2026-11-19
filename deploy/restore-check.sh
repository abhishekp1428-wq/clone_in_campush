#!/usr/bin/env bash
# Proves a backup restores, without going near the live database.
#
#   deploy/restore-check.sh                 # the newest dump in deploy/backups
#   deploy/restore-check.sh backups/<file>  # a particular one (.sql.gz)
#
# It starts a throwaway PostgreSQL (the same image the stack runs), on no
# network and with no published port, restores the dump into it, checks that
# what came back is a whole Campus Crush database, prints a few counts, and
# removes the container. Nothing it does touches the running stack.
#
# A backup that has never been restored is a hope, not a backup. Run this after
# any change to backup.sh, and once a month anyway (DEPLOY_ORACLE.md, step 13).

set -euo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$DEPLOY_DIR/backups}"
IMAGE="${RESTORE_IMAGE:-postgres:17-alpine}"
NAME="campus-crush-restore-check-$$"

dump="${1:-}"
if [ -z "$dump" ]; then
  dump="$(ls -1t "$BACKUP_DIR"/campus-crush-*.sql.gz 2>/dev/null | head -n 1 || true)"
fi
if [ -z "$dump" ] || [ ! -f "$dump" ]; then
  echo "[!] no dump to check (looked in $BACKUP_DIR)" >&2
  exit 1
fi
echo "[*] Checking $(basename "$dump")"

cleanup() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT

# A password nobody keeps: the container is on no network and lives a minute.
docker run -d --name "$NAME" --network none \
  -e POSTGRES_PASSWORD="$(head -c 18 /dev/urandom | base64)" \
  -e POSTGRES_USER=restore -e POSTGRES_DB=restore \
  "$IMAGE" >/dev/null

for _ in $(seq 1 60); do
  if docker exec "$NAME" pg_isready -U restore -d restore >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$NAME" pg_isready -U restore -d restore >/dev/null

echo "[*] Restoring"
# ON_ERROR_STOP: a restore that fails half way must fail this check, not end
# with a partly restored database that happens to answer the counts below.
gzip -cd "$dump" | docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U restore -d restore >/dev/null

query() {
  docker exec "$NAME" psql -At -U restore -d restore -c "$1"
}

revision="$(query "SELECT version_num FROM alembic_version")"
users="$(query "SELECT count(*) FROM users")"
profiles="$(query "SELECT count(*) FROM profiles")"
matches="$(query "SELECT count(*) FROM matches")"
orders="$(query "SELECT count(*) FROM payment_orders")"
tables="$(query "SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('public', 'private')")"

if [ -z "$revision" ] || [ "$tables" -lt 20 ]; then
  echo "[!] the restored database is not a whole Campus Crush database" >&2
  exit 1
fi

echo "[*] Restored: migration $revision, $tables tables"
echo "    users $users, profiles $profiles, matches $matches, payment orders $orders"
echo "[*] The backup restores."
