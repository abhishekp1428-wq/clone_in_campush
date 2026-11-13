#!/usr/bin/env bash
# Nightly PostgreSQL backup for the self-hosted stack.
#
# Nothing else is watching this database. There is no managed snapshot to fall
# back on, so this script is the only copy there will ever be — which is why it
# fails loudly instead of leaving a half-written file that looks like a backup.
#
# Install as the user that owns the stack:
#
#   crontab -e
#   15 3 * * * /opt/campus-crush/deploy/backup.sh >> /var/log/campus-crush-backup.log 2>&1
#
# Restore (this is the part worth rehearsing BEFORE you need it — see
# docs/production/DEPLOY_ORACLE.md step 13):
#
#   cd /opt/campus-crush/deploy
#   docker compose -f docker-compose.prod.yml stop api
#   gunzip -c backups/<file>.sql.gz \
#     | docker compose -f docker-compose.prod.yml exec -T postgres \
#         psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"
#   docker compose -f docker-compose.prod.yml start api
#
# The dump is taken with --clean --if-exists, so that restore drops and
# recreates each object and needs no empty database first.

set -euo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$DEPLOY_DIR/.env"
COMPOSE_FILE="$DEPLOY_DIR/docker-compose.prod.yml"
BACKUP_DIR="${BACKUP_DIR:-$DEPLOY_DIR/backups}"
# The AWS CLI, as a container, so nothing has to be installed on the host.
# From AWS's own registry rather than Docker Hub, whose anonymous pull limit
# would make a nightly job fail at random, and pinned, because the one job
# that must not surprise anyone is the backup. Bump it deliberately:
#   docker run --rm public.ecr.aws/aws-cli/aws-cli:latest --version
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-public.ecr.aws/aws-cli/aws-cli:2.40.2}"
KEEP_DAYS="${KEEP_DAYS:-14}"

if [ ! -f "$ENV_FILE" ]; then
  echo "[!] $ENV_FILE not found" >&2
  exit 1
fi

# Read single keys rather than sourcing the file: EMAIL_FROM holds a value like
# `Campus Crush <no-reply@…>`, which is not valid shell and would both fail to
# parse and attempt a redirection.
env_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | head -n 1
}

POSTGRES_USER="$(env_value POSTGRES_USER)"
POSTGRES_DB="$(env_value POSTGRES_DB)"
if [ -z "$POSTGRES_USER" ] || [ -z "$POSTGRES_DB" ]; then
  echo "[!] POSTGRES_USER or POSTGRES_DB missing from $ENV_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
final="$BACKUP_DIR/campus-crush-$stamp.sql.gz"
partial="$final.partial"
# A failed run must not leave something that looks restorable.
trap 'rm -f "$partial"' EXIT

echo "[*] Dumping $POSTGRES_DB at $stamp"
# pipefail matters here: without it a failing pg_dump piped into a succeeding
# gzip would exit 0 and write a valid .gz holding a truncated dump.
docker compose -f "$COMPOSE_FILE" exec -T postgres \
  pg_dump --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --clean --if-exists --no-owner --no-privileges \
  | gzip -9 >"$partial"

echo "[*] Verifying the archive"
gzip -t "$partial"
# pg_dump ends every complete dump with this line, and a dump cut short (the
# database went away, the disk filled up) never has it. Size can't tell the two
# apart: a new database with nobody in it dumps to about 14 KB. grep -c reads to
# the end, so pipefail can't mistake an early exit for a failure.
if ! gzip -cd "$partial" | tail -n 20 | grep -c "PostgreSQL database dump complete" >/dev/null; then
  echo "[!] the dump is incomplete — refusing to keep it" >&2
  exit 1
fi
if ! gzip -cd "$partial" | grep -c "CREATE TABLE public.users " >/dev/null; then
  echo "[!] the dump has no users table, so it isn't this database — refusing to keep it" >&2
  exit 1
fi
size="$(wc -c <"$partial")"

mv "$partial" "$final"
trap - EXIT
echo "[*] Wrote $final ($size bytes)"

# Offsite copy. A backup on the same disk as the database does not survive the
# disk, so this is the half that actually protects you. Skipped, loudly, when
# BACKUP_BUCKET is not configured.
BACKUP_BUCKET="$(env_value BACKUP_BUCKET)"
if [ -n "$BACKUP_BUCKET" ]; then
  # The bucket's own keys if the store is a separate S3-compatible one; otherwise
  # the AWS credentials the API already uses. Those keys may write a backup and
  # nothing else: the IAM policy grants PutObject and no delete, so a break-in
  # on this server cannot erase what is already offsite.
  endpoint="$(env_value MEDIA_S3_ENDPOINT_URL)"
  key_id="$(env_value MEDIA_ACCESS_KEY_ID)"
  secret="$(env_value MEDIA_SECRET_ACCESS_KEY)"
  [ -n "$key_id" ] || key_id="$(env_value AWS_ACCESS_KEY_ID)"
  [ -n "$secret" ] || secret="$(env_value AWS_SECRET_ACCESS_KEY)"
  region="$(env_value MEDIA_REGION)"
  echo "[*] Uploading to s3://$BACKUP_BUCKET/postgres/"
  # Through the environment, so neither key appears in the process list.
  AWS_ACCESS_KEY_ID="$key_id" AWS_SECRET_ACCESS_KEY="$secret" AWS_DEFAULT_REGION="${region:-auto}"     docker run --rm     -v "$BACKUP_DIR:/backup:ro"     -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION     "$AWS_CLI_IMAGE"     s3 cp "/backup/$(basename "$final")"     "s3://$BACKUP_BUCKET/postgres/$(basename "$final")"     ${endpoint:+--endpoint-url "$endpoint"}
else
  echo "[-] BACKUP_BUCKET not set: this backup exists only on this disk."
fi

echo "[*] Removing local dumps older than $KEEP_DAYS days"
find "$BACKUP_DIR" -name 'campus-crush-*.sql.gz' -type f -mtime "+$KEEP_DAYS" -print -delete

echo "[*] Done"
