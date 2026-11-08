#!/usr/bin/env bash
# Sets the password for the browser prompt in front of the operator console
# (/admin and /v1/admin/*), or replaces it. Run it on the server:
#
#   /opt/campus-crush/deploy/admin-gate.sh
#
# It prints the new password once. Save it in a password manager straight away:
# only its hash is kept (ADMIN_GATE_HASH in deploy/.env), so a lost password is
# replaced, not recovered, by running this again. Caddy restarts to pick it up,
# which takes the site offline for about a second.
#
# Why the gate exists: the console's own sign-in is an address and a 6-digit
# code, and five wrong codes lock that address for 15 minutes. Without the gate,
# anyone who found /admin could trip that lock and keep the operator out. With
# it, a stranger gets a password box and never reaches the code form.

set -euo pipefail

DEPLOY_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_FILE="$DEPLOY_DIR/.env"
COMPOSE=(docker compose -f "$DEPLOY_DIR/docker-compose.prod.yml")

if [ ! -f "$ENV_FILE" ]; then
  echo "[!] $ENV_FILE not found" >&2
  exit 1
fi
SITE_DOMAIN="$(sed -n 's/^SITE_DOMAIN=//p' "$ENV_FILE" | head -n 1)"
if [ -z "$SITE_DOMAIN" ]; then
  echo "[!] SITE_DOMAIN missing from $ENV_FILE" >&2
  exit 1
fi

# 144 random bits as 24 characters: nobody guesses that, so the hash can use a
# low bcrypt cost (10), and a flood of wrong passwords stays cheap for the server.
password="$(python3 -c 'import secrets; print(secrets.token_urlsafe(18))')"

# Through stdin, so the password never appears in the process list.
echo "[*] Hashing the new password"
hash="$(printf '%s\n' "$password" \
  | "${COMPOSE[@]}" exec -T caddy caddy hash-password --bcrypt-cost 10 \
  | tr -d '\r\n')"
case "$hash" in
  '$2a$'* | '$2b$'*) ;;
  *)
    echo "[!] Caddy didn't return a password hash. Is it running? (docker compose ps)" >&2
    exit 1
    ;;
esac
# Base64, because a bcrypt hash is full of `$`, which Docker Compose would read
# as variables when it loads .env. Caddy accepts either form.
encoded="$(printf '%s' "$hash" | base64 -w0)"

if grep -q '^ADMIN_GATE_HASH=' "$ENV_FILE"; then
  sed -i "s|^ADMIN_GATE_HASH=.*|ADMIN_GATE_HASH=$encoded|" "$ENV_FILE"
else
  printf '\n# The /admin password (deploy/admin-gate.sh). Only its hash.\nADMIN_GATE_HASH=%s\n' \
    "$encoded" >>"$ENV_FILE"
fi
chmod 600 "$ENV_FILE"

echo "[*] Restarting Caddy with the new password"
if ! "${COMPOSE[@]}" up -d --no-deps --force-recreate caddy >/dev/null 2>"$DEPLOY_DIR/.admin-gate.err"; then
  cat "$DEPLOY_DIR/.admin-gate.err" >&2
  echo "[!] Caddy didn't restart. The new hash is in .env; fix the error above and run" >&2
  echo "    ${COMPOSE[*]} up -d caddy" >&2
  exit 1
fi
rm -f "$DEPLOY_DIR/.admin-gate.err"

# Check both sides of the gate before saying it's done. Both answers are 401,
# so tell them apart by who sent it: the gate asks for a password, the API
# answers in JSON. The password goes to curl on stdin, not on its command line.
gate=""
through=""
for _ in $(seq 1 30); do
  gate="$(curl -s -o /dev/null -D - "https://$SITE_DOMAIN/v1/admin/me" \
    | grep -ci '^www-authenticate: basic' || true)"
  through="$(printf 'user = "operator:%s"\n' "$password" \
    | curl -s -K - "https://$SITE_DOMAIN/v1/admin/me" \
    | grep -c 'admin_authentication_required' || true)"
  [ "$gate" = 1 ] && [ "$through" = 1 ] && break
  sleep 1
done
if [ "$gate" != 1 ] || [ "$through" != 1 ]; then
  echo "[!] The gate didn't answer as expected (prompt=$gate, through=$through)." >&2
  echo "    Check: ${COMPOSE[*]} logs --tail 30 caddy" >&2
  exit 1
fi

cat <<EOF

[*] The console gate is on. Opening https://$SITE_DOMAIN/admin now asks for:

      Username:  operator
      Password:  $password

    Save both in your password manager now; this is the only time the password
    is shown. Then sign in to the console as usual (your address and the
    6-digit code). To change the password, run this script again.
EOF
