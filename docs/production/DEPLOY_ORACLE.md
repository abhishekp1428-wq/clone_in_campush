# Deploying the API on Oracle Cloud

The manual steps to put the Campus Crush API on an Oracle Cloud Always Free ARM
instance, with the web app on Vercel. Follow it top to bottom; the order
matters in a few places and those are called out.

Everything here was checked against this repository, and the stack in
`deploy/` was booted with `APP_ENV=production` before this was written. What
could not be checked from here — your Oracle, AWS and Razorpay consoles — is
marked **(console)**.

## The shape of it

```
            Vercel                      Oracle Cloud (Mumbai or Hyderabad)
  ┌────────────────────────┐    ┌──────────────────────────────────────────┐
  │ app.yourdomain.com     │    │ VM.Standard.A1.Flex — 2 OCPU / 12 GB     │
  │ the React build        │    │                                          │
  └───────────┬────────────┘    │  caddy   :80 :443  TLS, the only ports   │
              │ https + wss     │    │                                     │
              └────────────────▶│  api     :8000     FastAPI + uvicorn     │
                                │    ├── postgres    private network only  │
                                │    └── valkey      private network only  │
                                └──────────────────────────────────────────┘
                                             │
             AWS (SES, Rekognition, S3) ◀────┘      Razorpay ◀── webhook
```

PostgreSQL and Valkey are containers on the host's own Docker network with no
published ports. That is what `BACKING_SERVICES=private` asserts, and the API
verifies it at startup: if either hostname is something the outside world could
resolve, it refuses to start and tells you to use TLS instead.

## Before you start: three things with lead time

Do these first. Each one can block the launch by a day, and two of them stop
the API from starting at all.

### 1. Razorpay live keys — **the API will not start without them**

`APP_ENV=production` refuses the test-mode placeholders the app ships with: a
`rzp_test_` key cannot settle real money, and webhook signatures would be
checked against a secret Razorpay never signs with. You need a live
`RAZORPAY_KEY_ID` (starting `rzp_live_`), its secret, and a webhook secret.

Note `docs/OPEN_ITEMS.md` item 1 while you are in there: Crush (₹49/week) is
buyable today, Crush+ (₹99/month) is not. That is unfinished subscription work,
not a deployment problem, and the Plan screen already says so.

### 2. Amazon SES production access — **sign-in codes fail silently without it**

A new SES account is in the sandbox, where it can only send to addresses you
have individually verified. Every student's sign-in code would be rejected and
the app would look broken for no visible reason. Request production access for
the `ap-south-1` region; approval can take 24 hours.

### 3. A domain you control

Caddy gets its TLS certificate from Let's Encrypt, which requires DNS to point
at the instance **before** the first start. Let's Encrypt rate-limits failed
attempts, so getting this in place early is worth it.

A domain is also what makes the session cookie work. `app.yourdomain.com`
calling `api.yourdomain.com` is *same-site* (one registrable domain), so the
default `SESSION_COOKIE_SAMESITE=lax` applies. A frontend left on
`something.vercel.app` talking to your own API domain is *cross-site*: it needs
`SameSite=none`, and that cookie is a third-party cookie, which Safari blocks
today and Chrome is phasing out. Put both on your own domain.

---

## 1. Oracle account, and the one irreversible choice **(console)**

Sign up at <https://www.oracle.com/cloud/free/>. During sign-up you choose a
**home region** — pick **Mumbai (ap-mumbai-1)** or **Hyderabad
(ap-hyderabad-1)**.

This cannot be changed later, and Always Free compute must live in your home
region: *"You must create the Always Free compute instances in your home
region."* Choosing Frankfurt here means every request from Gwalior crosses the
planet, permanently.

## 2. Upgrade to Pay As You Go **(console)**

Counter-intuitive but correct: add a card and upgrade. Oracle still charges
nothing for Always Free resources — *"Oracle doesn't charge for Always Free
resources after you upgrade, and will only charge you for resource usage above
the Always Free limits."*

What it buys you is immunity from reclamation. Oracle reclaims idle Always Free
instances, judged over a 7-day window on CPU (95th percentile), network **and**
memory all being under 20%. A quiet week at your app's launch should not cost
you the server.

Set a **budget alert** at a low figure (₹100, say) at the same time, so
anything that does fall outside Always Free is noticed immediately.

## 3. Create the instance **(console)**

Compute → Instances → Create instance.

| Field | Value |
|---|---|
| Shape | **VM.Standard.A1.Flex** (Ampere, ARM) |
| OCPUs / Memory | **2 OCPU / 12 GB** |
| Image | **Canonical Ubuntu 24.04** (the aarch64 build) |
| Boot volume | **100 GB** |
| Public IPv4 | Assign |
| SSH keys | Paste your public key |

2 OCPU / 12 GB is the current Always Free maximum. Oracle halved it from 4
OCPU / 24 GB in mid-2026 without announcing it, so do not design anything
around having more — and treat the possibility of another cut as real.

100 GB of the 200 GB free block-storage allowance leaves room for the database,
images and backups with plenty spare.

**If you get "Out of host capacity":** Oracle acknowledges this as a temporary
shortage of Always Free shapes in a region. Retry later, or try the other
Indian region — but remember the home region is fixed at sign-up, so if you
have already chosen, retrying is the only option.

## 4. Open ports 80 and 443 — in **two** places **(console + shell)**

This is the step people lose an afternoon to.

**a. The virtual network.** Networking → Virtual Cloud Networks → your VCN →
the public subnet's Security List → Add Ingress Rules:

| Source | Protocol | Destination port |
|---|---|---|
| `0.0.0.0/0` | TCP | 80 |
| `0.0.0.0/0` | TCP | 443 |

**b. The instance's own firewall.** Oracle's Ubuntu images ship an iptables
ruleset that accepts SSH and little else:

```bash
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

Docker inserts its own rules for published ports, and traffic to a container is
forwarded rather than passing through `INPUT`, so 80 and 443 may well work
without this. Add the rules anyway: it costs nothing and means the result does
not depend on chain ordering between Docker and Oracle's defaults. Verify from
*outside* the box in step 12 — testing from the instance itself proves nothing
about either firewall.

## 5. DNS **(console)**

At your registrar, an **A record**: `api.yourdomain.com` → the instance's
public IP. Point the app's own name at Vercel per step 14.

Confirm it has propagated before step 11:

```bash
dig +short api.yourdomain.com
```

## 6. Install Docker on the instance **(shell)**

```bash
ssh ubuntu@api.yourdomain.com

sudo apt-get update && sudo apt-get upgrade -y
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"
```

Log out and back in for the group change, then check `docker run --rm hello-world`.

Unattended security updates are worth having on a box you will not log into
often:

```bash
sudo apt-get install -y unattended-upgrades
sudo dpkg-reconfigure --priority=low unattended-upgrades
```

The image builds **on** the instance, so it is compiled natively for ARM. No
cross-building, no registry, no `--platform` flag. Every base image the
Dockerfile uses (`python:3.11.9-slim`, the `uv` binary, `postgres:17-alpine`,
`valkey/valkey:8-alpine`, `caddy:2.10-alpine`) publishes an arm64 build.

## 7. AWS — one IAM user, one role, SES **(console)**

The API needs AWS for three things: sending email (SES), face liveness and
photo moderation (Rekognition), and the media bucket (S3). There is no instance
role outside AWS, so it authenticates with an IAM user's access key.

**a. Create the IAM user** `campus-crush-api`, programmatic access only, and
attach this inline policy. These are exactly the calls the code makes — no
more:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "Email",
      "Effect": "Allow",
      "Action": "ses:SendEmail",
      "Resource": "*"
    },
    {
      "Sid": "LivenessAndModeration",
      "Effect": "Allow",
      "Action": [
        "rekognition:CreateFaceLivenessSession",
        "rekognition:GetFaceLivenessSessionResults",
        "rekognition:DetectModerationLabels"
      ],
      "Resource": "*"
    },
    {
      "Sid": "AssumeTheBrowsersLivenessRole",
      "Effect": "Allow",
      "Action": "sts:AssumeRole",
      "Resource": "arn:aws:iam::ACCOUNT_ID:role/CampusCrushLiveness"
    },
    {
      "Sid": "Media",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::campus-crush-media/*"
    }
  ]
}
```

Keep the access key id and secret for `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`.

**b. Create the role the browser borrows.** Face liveness runs in the student's
browser, so the API assumes a role and hands the browser credentials that can
do exactly one thing. Create a role named `CampusCrushLiveness`:

*Permissions policy:*

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "rekognition:StartFaceLivenessSession",
      "Resource": "*"
    }
  ]
}
```

*Trust policy* — only your API user may assume it:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "AWS": "arn:aws:iam::ACCOUNT_ID:user/campus-crush-api" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

The API narrows it further at call time with a session policy, and asks for the
STS minimum of 900 seconds. Leave the role's maximum session duration at its
default.

Its ARN goes in `LIVENESS_CLIENT_ROLE_ARN`.

**c. SES.** In `ap-south-1`: verify your sending domain (add the DKIM records
at your registrar), then request production access as described above. Set
`EMAIL_FROM` to an address on the verified domain.

## 8. The S3 media bucket — CORS and lifecycle **(console)**

Create bucket `campus-crush-media` in `ap-south-1`, with **Block all public
access ON**. Nothing is served publicly; the app hands out short-lived
presigned URLs.

Two pieces of bucket configuration the application does **not** set for you.
Locally `python -m app.cli media setup-local-bucket` applies them, and that
command refuses to run against a deployed environment on purpose — a deployed
bucket is not the app's to reconfigure. So set them by hand.

**CORS** — the browser uploads straight to the bucket, so the bucket must
accept the app's origin. Use exactly the origins in `CORS_ALLOWED_ORIGINS`:

```json
[
  {
    "AllowedOrigins": ["https://app.yourdomain.com"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 600
  }
]
```

**Lifecycle** — an upload that was never processed should not be kept:

| Rule | Value |
|---|---|
| Name | `expire-unprocessed-uploads` |
| Prefix | `uploads/` |
| Expiration | 1 day |

### Why S3 and not Cloudflare R2

R2 is cheaper and has no egress fees, and it was the first choice — but it
cannot host this upload flow. The browser uploads with a **presigned POST**
whose policy pins the exact byte count (`["content-length-range", size, size]`
in `app/infra/storage.py`), so S3 itself rejects an upload of any other size.
Cloudflare's own documentation states: *"`POST` (multipart form uploads via
HTML forms) is not currently supported"*, and R2 documents no
`content-length-range` equivalent. Moving to a presigned PUT would work there,
but would turn an enforced size limit into an advisory one.

If S3 egress becomes a real cost later, the supported route is a self-hosted
S3-compatible store that *does* implement POST — MinIO, or the RustFS the local
stack already uses — on this same instance, using Oracle's 10 TB/month free
egress. The configuration for that is already in place and tested: set
`MEDIA_S3_ENDPOINT_URL` (https) plus the two `MEDIA_*_KEY` values. Oracle's own
Object Storage is not a safe choice here: its S3 compatibility list omits
`PostObject` without stating it is unsupported, and its free tier allows only
50,000 requests a month, which a photo feed would exhaust quickly.

## 9. Razorpay **(console)**

In the Razorpay dashboard, add a webhook:

- **URL:** `https://api.yourdomain.com/v1/payments/webhook`
- **Secret:** a value you generate; it goes in `RAZORPAY_WEBHOOK_SECRET`

## 10. Clone and configure **(shell)**

```bash
sudo mkdir -p /opt/campus-crush
sudo chown "$USER":"$USER" /opt/campus-crush
git clone <your-repo-url> /opt/campus-crush
cd /opt/campus-crush/deploy

cp .env.example .env
chmod 600 .env
```

Generate the three secrets **on the server**, so each exists in one place only:

```bash
echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
echo "AUTH_SECRET=$(openssl rand -hex 32)"
echo "FIELD_ENCRYPTION_KEYS=v1:$(openssl rand -hex 32)"
```

Hex rather than base64 deliberately: the password is substituted into
`DATABASE_URL`, and base64's `/` and `+` would be parsed as part of the URL
instead of the password.

Now edit `.env` and fill in everything. `deploy/.env.example` documents each
value; `deploy/.env` is gitignored, and a test asserts that.

**`FIELD_ENCRYPTION_KEYS` is not recoverable.** It decrypts students' private
profile fields. Lose it and that data is gone — back it up somewhere other than
this instance, today.

## 11. First boot **(shell)**

```bash
cd /opt/campus-crush/deploy
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f api
```

The first build takes a few minutes. The entrypoint waits for PostgreSQL, runs
`alembic upgrade head`, and only then starts Uvicorn, so first boot is slower
than later restarts — the healthcheck allows 120 seconds for it.

You are looking for a `startup` log line, then `Application startup complete`.
If the API exits instead, the configuration was rejected and the message names
the variable. The appendix lists what production refuses and why.

Watch Caddy get its certificate:

```bash
docker compose -f docker-compose.prod.yml logs caddy | grep -i certificate
```

## 12. Verify **(shell, from your own machine)**

Run these from your laptop, not the instance — that is the only way to test
both firewalls.

```bash
# TLS and liveness
curl -i https://api.yourdomain.com/health/live

# Dependencies
curl -s https://api.yourdomain.com/health/ready
# {"status":"ready","checks":{"database":"ok","redis":"ok"}}

# http must redirect to https
curl -sI http://api.yourdomain.com/health/live | head -1

# The database must NOT be reachable from the internet.
# Both must print "refused" (this form works in Git Bash on Windows, where
# there is no nc).
for p in 5432 6379; do
  (echo > /dev/tcp/api.yourdomain.com/$p) 2>/dev/null \
    && echo "$p OPEN — stop and fix this" || echo "$p refused"
done

# The WebSocket must upgrade (101)
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "Origin: https://app.yourdomain.com" \
     https://api.yourdomain.com/v1/realtime | head -1
```

The WebSocket closes immediately without a session cookie — that is correct.
A `101` proves Caddy passes the upgrade through; anything else means the proxy
is in the way.

Then the only test that really counts: on a phone, sign up with a real
`@mitsgwl.ac.in` address and go all the way through — code by email, liveness,
ID card photo, profile, a photo upload, a swap, and a chat message with a
second account. That exercises SES, Rekognition, STS, S3 and the WebSocket in
the order a student will.

## 13. Backups, and a restore you have actually run **(shell)**

Nothing is watching this database. There is no managed snapshot to fall back
on, so this is the step that decides whether a bad day is an inconvenience or
the end of the project.

```bash
chmod +x /opt/campus-crush/deploy/backup.sh
crontab -e
```

```cron
15 3 * * * /opt/campus-crush/deploy/backup.sh >> /var/log/campus-crush-backup.log 2>&1
```

For an offsite copy, create a second, separate S3 bucket, add
`BACKUP_BUCKET=campus-crush-backups` to `deploy/.env`, and give the IAM user
`s3:PutObject` on it. A backup on the same disk as the database does not
survive the disk.

**Rehearse the restore now, while there is nothing to lose:**

```bash
cd /opt/campus-crush/deploy
./backup.sh                                     # take one
docker compose -f docker-compose.prod.yml stop api
gunzip -c backups/<newest>.sql.gz \
  | docker compose -f docker-compose.prod.yml exec -T postgres \
      psql -U campus_crush -d campus_crush
docker compose -f docker-compose.prod.yml start api
curl -s https://api.yourdomain.com/health/ready
```

A backup you have never restored is a guess. Put a reminder in your calendar to
repeat this every few months.

## 14. The web app on Vercel **(console)**

Import the repository and **set Root Directory to `frontend`**. This is not a
convenience: `frontend/vercel.json` is only read when it sits at the root
Vercel builds from. Miss it and the build still succeeds, the home page still
loads, and every deep link 404s — open `/discover` directly, or press reload
anywhere but `/`, and the deploy looks broken.

Vercel then picks up `frontend/vercel.json`, which is committed:

| Setting | Why |
|---|---|
| `rewrites: /(.*) → /index.html` | The app routes in the browser (`BrowserRouter`). Vercel serves a real file if one matches and only then rewrites, so assets and fonts are untouched — this catches `/discover`, `/duo/…/chat` and the rest. **This is the one that matters.** |
| `buildCommand` / `outputDirectory` | Stated rather than detected, so a Vercel change of defaults cannot alter the build. |
| `Cache-Control` on `/assets/(.*)` | Vite fingerprints those filenames, so they are safe to cache forever. Everything else, `index.html` included, keeps Vercel's revalidating default — an `index.html` cached past a deploy would point at asset hashes that no longer exist. |
| `nosniff`, `DENY`, `Referrer-Policy`, HSTS | The API sets its own headers (`app/core/middleware.py`); these cover the HTML and assets Vercel serves, which the API never sees. |

There is deliberately **no Content-Security-Policy**. A correct one here has to
allow the liveness camera component, Google Identity, the S3 photo origin and
framer-motion's inline styles; a wrong one breaks sign-up in a way that only
shows on a real device. It belongs in a change of its own, tested on hardware.

Under **Settings → Node.js Version**, choose **22.x**. `package.json` asks for
`>=20.19.0`, which Vercel is free to satisfy with whatever it likes; naming the
major means a Vercel default changing cannot move your build.

Set **`VITE_API_ORIGIN=https://api.yourdomain.com`**.

The tempting alternative is to leave it empty and add a `vercel.json` rewrite
sending `/v1/*` to the API, which would keep everything same-origin. Don't.
The HTTP calls would work, but **proxying a WebSocket upgrade through a Vercel
rewrite is not something Vercel documents or guarantees** — their edge network
generally terminates WebSocket connections at the load balancer, and reports of
rewrites carrying upgrades are inconsistent and version-dependent. If it fails
you do not get an error you would notice: chat, games and Duo rooms simply stop
updating while the rest of the app looks fine.

Pointing `VITE_API_ORIGIN` at the API directly avoids the question entirely.
The app builds its socket URL from that same variable (`realtimeUrl()` in
`src/services/realtime/RealtimeClient.ts`), so both the API calls and the
WebSocket go straight to Caddy, which does proxy upgrades — step 12 verifies
it with a `101`.

Add your own domain (`app.yourdomain.com`) in Vercel, then make sure
`CORS_ALLOWED_ORIGINS` in `deploy/.env` lists that exact origin and restart the
API. An origin missing from that list does not break browsing — it refuses
every POST, which shows up as "You can't do that" when someone tries to sign
out. That exact failure is written up in `docs/OPEN_ITEMS.md` item 3.

Keep `SESSION_COOKIE_SAMESITE=lax` as long as the app and the API share a
registrable domain. Only if they do not must it become `none`, with the
third-party-cookie problems described at the top.

**Preview deployments will not be able to sign in**, and that is worth knowing
before it confuses someone. Every pull request gets its own URL
(`campus-crush-<hash>.vercel.app`), which is not in `CORS_ALLOWED_ORIGINS` and
is cross-site to your cookie domain, so browsing works and every write answers
403. Either add each preview origin you actually want to use and set
`SESSION_COOKIE_SAMESITE=none`, or treat previews as build checks only and test
signed-in behaviour on production and locally. Scope `VITE_API_ORIGIN` to the
Production environment so a preview cannot quietly write to the real database.

## 15. Routine operations **(shell)**

```bash
cd /opt/campus-crush/deploy

# Deploy a new version
git pull && docker compose -f docker-compose.prod.yml up -d --build

# Logs
docker compose -f docker-compose.prod.yml logs -f api
docker compose -f docker-compose.prod.yml logs --since 1h api | grep '"level": "error"'

# A psql prompt
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush

# Operator tasks (plan grants, ID-check queue, college admin)
docker compose -f docker-compose.prod.yml exec api python -m app.cli --help

# Restart just the API
docker compose -f docker-compose.prod.yml restart api

# Disk, which is the thing most likely to fill
df -h && docker system df
```

Migrations run automatically on every start, so a deploy that adds one needs
nothing extra. Because migrations run in the entrypoint, do not scale the API
to more than one replica without changing that — two containers running
`alembic upgrade head` at once will race.

---

## Appendix: what production refuses, and why

`APP_ENV=production` validates its configuration before serving anything and
exits with a message naming the variable. The checks live in
`_validate_for_environment` in `backend/app/core/config.py`.

| It refuses | Because |
|---|---|
| `CORS_ALLOWED_ORIGINS` with an `http://` origin | A session cookie sent over plaintext is a session anyone on the network can take |
| Non-TLS PostgreSQL or Redis, unless `BACKING_SERVICES=private` | Credentials and every message would cross a network in the clear |
| `BACKING_SERVICES=private` with a publicly resolvable host | The setting claims the traffic never leaves the machine; if that is false, the claim has to be |
| `DATABASE_ECHO=true` | Every query, with its parameters, into the logs |
| An `AUTH_SECRET` under 48 characters, or containing `local`/`change-me`/`test` | A guessable secret forges sign-in codes |
| `FIELD_ENCRYPTION_KEYS` secrets under 43 characters, or with those same markers | It encrypts students' private fields |
| `EMAIL_TRANSPORT` other than `ses`, or a missing `SES_REGION` | Nothing would send sign-in codes |
| `LIVENESS_PROVIDER=local_dev` or `MEDIA_MODERATION_PROVIDER=local_dev` | The local stand-ins approve everybody and everything |
| `ID_CHECK_AUTO_APPROVE=true` | A deployment must never answer its own identity checks |
| `MEDIA_BUCKET` containing `local` | A deployment sharing a developer's bucket |
| `MEDIA_S3_ENDPOINT_URL` over `http://`, or without credentials | Off AWS there is no instance role to sign with, and a bucket nobody can sign for is worse than a refusal to start |
| A `rzp_test_` key, or short payment secrets | Real money against a key that cannot settle it |

Each of these has cost somebody a production incident somewhere. The API
failing to start is the cheapest possible version of that.
