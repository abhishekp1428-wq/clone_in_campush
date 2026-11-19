#!/usr/bin/env bash
# Tells a person when the server needs one. Until this, nothing did: the
# container healthcheck restarted the API and told nobody, a full disk or a
# stopped backup would have been found by a student.
#
# Every 5 minutes, from the stack owner's crontab:
#
#   */5 * * * * /opt/campus-crush/deploy/watchdog.sh >> /var/log/campus-crush-watchdog.log 2>&1
#
# It checks that the site answers ready from outside the containers, that no
# service is down or unhealthy, the disk, Valkey's memory (it refuses writes
# when full, which locks students out), and that last night's backup exists.
# A problem is emailed through SES, from EMAIL_FROM, with the AWS credentials
# the API already sends sign-in codes with, to ALERT_EMAIL (set it in .env).
# The same problem is not emailed again for ALERT_REPEAT_MINUTES (default 6
# hours); a recovery is emailed once.

set -uo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$DEPLOY_DIR/.env"
COMPOSE=(docker compose -f "$DEPLOY_DIR/docker-compose.prod.yml")
BACKUP_DIR="${BACKUP_DIR:-$DEPLOY_DIR/backups}"
STATE_DIR="${STATE_DIR:-$DEPLOY_DIR/.watchdog}"
AWS_CLI_IMAGE="${AWS_CLI_IMAGE:-public.ecr.aws/aws-cli/aws-cli:2.40.2}"
DISK_LIMIT_PERCENT="${DISK_LIMIT_PERCENT:-85}"
VALKEY_LIMIT_PERCENT="${VALKEY_LIMIT_PERCENT:-80}"
BACKUP_MAX_AGE_HOURS="${BACKUP_MAX_AGE_HOURS:-26}"

env_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | head -n 1
}

SITE_DOMAIN="$(env_value SITE_DOMAIN)"
ALERT_EMAIL="$(env_value ALERT_EMAIL)"
ALERT_REPEAT_MINUTES="$(env_value ALERT_REPEAT_MINUTES)"
ALERT_REPEAT_MINUTES="${ALERT_REPEAT_MINUTES:-360}"
problems=()

# --- the checks ------------------------------------------------------------------------------

# From outside the containers, through Caddy and TLS, as a student reaches it.
if ! curl -fsS --max-time 10 -o /dev/null "https://$SITE_DOMAIN/health/ready"; then
  problems+=("https://$SITE_DOMAIN/health/ready does not answer ready")
fi

# Every long-running service up and, where it has a healthcheck, healthy.
# (`web` copies the app into a volume and exits by design.)
for service in postgres valkey api caddy; do
  id="$("${COMPOSE[@]}" ps -q "$service" 2>/dev/null)"
  if [ -z "$id" ]; then
    problems+=("$service is not running")
    continue
  fi
  state="$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")"
  case "$state" in
    "running healthy" | "running ") ;;
    *) problems+=("$service is $state") ;;
  esac
done

used="$(df -P / | awk 'NR == 2 { gsub("%", "", $5); print $5 }')"
if [ -n "$used" ] && [ "$used" -ge "$DISK_LIMIT_PERCENT" ]; then
  problems+=("the disk is ${used}% full")
fi

memory="$("${COMPOSE[@]}" exec -T valkey valkey-cli info memory 2>/dev/null | tr -d '\r')"
valkey_used="$(printf '%s\n' "$memory" | sed -n 's/^used_memory://p')"
valkey_max="$(printf '%s\n' "$memory" | sed -n 's/^maxmemory://p')"
if [ -n "$valkey_used" ] && [ -n "$valkey_max" ] && [ "$valkey_max" -gt 0 ]; then
  valkey_percent=$((valkey_used * 100 / valkey_max))
  if [ "$valkey_percent" -ge "$VALKEY_LIMIT_PERCENT" ]; then
    problems+=("Valkey is at ${valkey_percent}% of its memory; at 100% sign-in and likes stop")
  fi
fi

newest="$(ls -1t "$BACKUP_DIR"/campus-crush-*.sql.gz 2>/dev/null | head -n 1)"
if [ -z "$newest" ]; then
  problems+=("there is no database backup in $BACKUP_DIR")
else
  age_hours=$(( ($(date +%s) - $(stat -c %Y "$newest")) / 3600 ))
  if [ "$age_hours" -ge "$BACKUP_MAX_AGE_HOURS" ]; then
    problems+=("the newest database backup is ${age_hours} hours old")
  fi
fi

# --- telling someone -------------------------------------------------------------------------

mkdir -p "$STATE_DIR"
state_file="$STATE_DIR/last"
sent_file="$STATE_DIR/sent"
now="$(date +%s)"
summary="$(printf '%s\n' "${problems[@]+"${problems[@]}"}")"
previous="$(cat "$state_file" 2>/dev/null || true)"
last_sent="$(cat "$sent_file" 2>/dev/null || echo 0)"

send() {
  local subject="$1" body="$2"
  if [ -z "$ALERT_EMAIL" ]; then
    echo "[!] ALERT_EMAIL is not set in .env: nobody was told" >&2
    return 1
  fi
  local sender region key_id secret message status
  sender="$(env_value EMAIL_FROM)"
  region="$(env_value SES_REGION)"
  key_id="$(env_value AWS_ACCESS_KEY_ID)"
  secret="$(env_value AWS_SECRET_ACCESS_KEY)"
  # The message as SES's JSON, written by Python (on every Ubuntu) so a quote or
  # a line break in it can't break the command.
  message="$(mktemp -d)"
  WATCHDOG_FROM="$sender" WATCHDOG_TO="$ALERT_EMAIL" \
    WATCHDOG_SUBJECT="$subject" WATCHDOG_BODY="$body" \
    python3 - "$message/email.json" <<'PY'
import json, os, sys
email = {
    "FromEmailAddress": os.environ["WATCHDOG_FROM"],
    "Destination": {"ToAddresses": [os.environ["WATCHDOG_TO"]]},
    "Content": {
        "Simple": {
            "Subject": {"Data": os.environ["WATCHDOG_SUBJECT"]},
            "Body": {"Text": {"Data": os.environ["WATCHDOG_BODY"]}},
        }
    },
}
with open(sys.argv[1], "w", encoding="utf-8") as handle:
    json.dump(email, handle)
PY
  # Through the environment, so neither key appears in the process list.
  AWS_ACCESS_KEY_ID="$key_id" AWS_SECRET_ACCESS_KEY="$secret" AWS_DEFAULT_REGION="$region" \
    docker run --rm \
    -v "$message:/message:ro" \
    -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_DEFAULT_REGION \
    "$AWS_CLI_IMAGE" \
    sesv2 send-email --cli-input-json file:///message/email.json >/dev/null
  status=$?
  rm -rf "$message"
  return "$status"
}

if [ -n "$summary" ]; then
  echo "[!] $(date -u +%FT%TZ) $(printf '%s; ' "${problems[@]}")"
  if [ "$summary" != "$previous" ] || [ $((now - last_sent)) -ge $((ALERT_REPEAT_MINUTES * 60)) ]; then
    if send "Campus Crush needs attention" "$(printf 'On %s:\n\n%s\n' "$SITE_DOMAIN" "$summary")"; then
      echo "$now" >"$sent_file"
    fi
  fi
elif [ -n "$previous" ]; then
  echo "[*] $(date -u +%FT%TZ) recovered"
  send "Campus Crush is healthy again" "Everything the watchdog checks on $SITE_DOMAIN is fine again." || true
  rm -f "$sent_file"
fi
printf '%s' "$summary" >"$state_file"
