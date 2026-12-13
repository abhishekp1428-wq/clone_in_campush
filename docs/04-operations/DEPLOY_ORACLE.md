# Deploying Campus Crush on Oracle Cloud

The manual steps to put Campus Crush on one Oracle Cloud Always Free ARM
instance: the web app, the API, and the Android app's download, all from one
domain. Follow it top to bottom; the order matters in a few places and those
are called out.

Everything here was checked against this repository, and the stack in
`deploy/` was booted with `APP_ENV=production` before this was written. What
could not be checked from here — your Oracle, AWS and Razorpay consoles — is
marked **(console)**.

## The shape of it

One origin serves everything. The web app and the API share a domain, so the
session cookie is first-party.

```
                       Oracle Cloud (Mumbai or Hyderabad)
     ┌──────────────────────────────────────────────────────────────┐
     │ VM.Standard.A1.Flex — 2 OCPU / 12 GB, Always Free            │
     │                                                              │
 ───▶│ caddy  :80 :443   TLS. The only published ports.             │
https│   ├── /            the React build, from the `web` volume    │
 wss │   ├── /v1/*    ──▶ api   :8000   FastAPI + uvicorn           │
     │   └── /health/* ──▶                 ├── postgres   private   │
     │                                     └── valkey     private   │
     └──────────────────────────────────────────────────────────────┘
                   │                            │
   AWS (SES, Rekognition, S3) ◀─────────────────┘    Razorpay ◀── webhook
```

**Why one origin rather than a CDN for the frontend.** Safari has blocked
third-party cookies by default since 2020. A web app on a different registrable
domain from the API — `something.pages.dev` or `something.vercel.app` talking
to `api.yourdomain.com` — needs `SameSite=none`, and that cookie is a
third-party cookie: students on iPhones would not stay signed in, while it
worked perfectly on your laptop. Serving both from one name removes the
question, needs no purchased domain to start, and costs nothing.

Moving the frontend to a CDN later is a supported change rather than a rewrite.
Step 14 covers it.

PostgreSQL and Valkey are containers on the host's own Docker network with no
published ports. That is what `BACKING_SERVICES=private` asserts, and the API
verifies it at startup: if either hostname is something the outside world could
resolve, it refuses to start and tells you to use TLS instead.

## Before you start: three things with lead time

Do these first. Each one can block the launch by a day, and two of them stop
the API from starting at all.

### 1. Razorpay — test keys today, live keys before real money

Launch on `APP_ENV=staging` with Razorpay **test** keys: Checkout, the bank
step, the webhook and the plan appearing all run for real, and no money moves.
`APP_ENV=production` accepts only a **live** key (`rzp_live_…`), and Razorpay
issues those after it activates your account (KYC and a review of the site),
which can take days. Submit the activation now; step 9 covers both modes.

Note `docs/06-ideas-and-backlog/OPEN_ITEMS.md` item 1 while you are in there: Crush (₹49/week) is
buyable today, Crush+ (₹99/month) is not. That is unfinished subscription work,
not a deployment problem, and the Plan screen already says so.

### 2. Amazon SES production access — **sign-in codes fail silently without it**

A new SES account is in the sandbox, where it can only send to addresses you
have individually verified. Every student's sign-in code would be rejected and
the app would look broken for no visible reason. Request production access for
the `ap-south-1` region; approval can take 24 hours. **Granted for this account
on 13 Nov 2026** (case 179395882900491), so this is only for a fresh account.

To check an account either way, try sending to an address that is *not* verified
in SES: the sandbox refuses it with `MessageRejected - Email address is not
verified`, and a live account accepts it.

SES also needs DNS records on the domain you send from: three DKIM records
and a DMARC record on `campuscrush.cc`, added at GoDaddy (step 7c).

### 3. The domain, pointed at the instance

The site is **`campuscrush.cc`**, registered at GoDaddy. One name serves the
landing page, the web app and the API, and `www.campuscrush.cc` redirects to
it. Because the app and the API share that name, the session cookie is
first-party and works in every browser.

Caddy gets its TLS certificates from Let's Encrypt, which requires DNS to point
at the instance **before** the first start. Let's Encrypt rate-limits failed
attempts, so get this in place early.

Turn on two-step verification for the GoDaddy account and keep the domain
locked. The Android app opens whatever this name points at, so whoever controls
the GoDaddy account controls the app.

Moving to another name later is `SITE_DOMAIN` in `deploy/.env`, the CORS
origin beside it, the bucket's CORS rule from step 8, the Razorpay webhook URL
(step 9), the link-preview tags in `frontend/index.html` with
`frontend/public/robots.txt` and `sitemap.xml`, and a new APK (step 13), which
everyone has to install.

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

The new rules must go **above** the `REJECT` rule, or they do nothing, and its
position varies between images. Find its number first:

```bash
sudo iptables -L INPUT --line-numbers -n
```

Then insert at that number. On the Ubuntu 24.04 image used here `REJECT` was
line 5:

```bash
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo iptables -I INPUT 5 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo netfilter-persistent save
```

Docker inserts its own rules for published ports, and traffic to a container is
forwarded rather than passing through `INPUT`, so 80 and 443 may well work
without this. Add the rules anyway: it costs nothing and means the result does
not depend on chain ordering between Docker and Oracle's defaults. Verify from
*outside* the box in step 12 — testing from the instance itself proves nothing
about either firewall.

## 5. DNS **(console)**

Two records at GoDaddy: one name serves everything, and `www` only redirects
to it.

**First, make the instance's IP permanent.** Oracle gives a new instance an
*ephemeral* public IP. It survives a stop and start, but it's deleted if the
instance is ever terminated or rebuilt, and the domain would then point at
someone else's machine. A *reserved* IP stays yours until you delete it.

Oracle can't convert one into the other, so the address changes: do this before
you set up DNS. On the instance, go to **Networking** → **Attached VNICs** → the
VNIC → **IP administration** → **⋯** → **Edit**:

1. Set **Public IP type** to **No public IP** and click **Update**. This deletes
   the ephemeral address.
2. Open **Edit** again, choose **Reserved public IP**, create a new one, and
   click **Update**.

Don't use **Reserve IPv4 address** in that menu: it reserves the private address.
A reserved IP attached to a running instance is free.

**Then the records.** At GoDaddy: **My Products** → `campuscrush.cc` → **DNS**.

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `@` | the reserved IP (`92.4.82.112`) | 1 Hour |
| CNAME | `www` | `@` | 1 Hour |

A new GoDaddy domain comes with a parking record, `A @ Parked`, which sends the
name to GoDaddy's own servers. **Edit** that record to the IP rather than adding
a second one: with two A records, half the visitors and Let's Encrypt reach the
parking page. If **Forwarding** is switched on for the domain, delete it; it
overrides the A record.

`campuscrush.cc` is `SITE_DOMAIN` in `deploy/.env`, and `https://campuscrush.cc`
is `CORS_ALLOWED_ORIGINS`. Confirm both names resolve to the IP alone before
step 11, because a failed certificate attempt counts against Let's Encrypt's
rate limit:

```bash
dig +short campuscrush.cc       # only 92.4.82.112
dig +short www.campuscrush.cc   # campuscrush.cc. then 92.4.82.112
```

## 6. Install Docker on the instance **(shell)**

```bash
ssh ubuntu@campuscrush.cc   # or the instance's IP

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

## 7. AWS — one IAM user, SES **(console)**

The API needs AWS for three things: sending email (SES), photo moderation
(Rekognition), and the media bucket (S3). The human check needs nothing from
AWS: the API runs it itself. There is no instance role outside AWS, so it
authenticates with an IAM user's access key.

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
      "Sid": "Moderation",
      "Effect": "Allow",
      "Action": "rekognition:DetectModerationLabels",
      "Resource": "*"
    },
    {
      "Sid": "Media",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::campus-crush-media/*"
    },
    {
      "Sid": "MediaMissingMeansNotFound",
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::campus-crush-media"
    }
  ]
}
```

`s3:ListBucket` looks unrelated, but without it S3 answers `403` rather than `404`
for an object that doesn't exist, and the app would treat a missing upload as a
storage failure.

Keep the access key id and secret for `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY`.

**b. (Removed.)** Amazon's face liveness and its `CampusCrushLiveness` role were
replaced by the API's own check in November 2026 (app 1.7). A server set up before then
can delete that role and drop the `CreateFaceLivenessSession`,
`GetFaceLivenessSessionResults` and `sts:AssumeRole` lines from the user's
policy.

**c. SES.** Sign-in codes come from `no-reply@campuscrush.cc`, signed for the
domain so they don't land in spam. In `ap-south-1`:

1. **Identities** → **Create identity** → **Domain**: `campuscrush.cc`. Keep
   **Easy DKIM** with **RSA_2048_BIT**, and leave **Publish DNS records to Route
   53** unticked: the DNS is at GoDaddy.
2. SES shows three **CNAME** records. Add each at GoDaddy (**DNS** → **Add New
   Record** → **CNAME**). GoDaddy appends the domain to the name itself, so the
   **Name** is only the part before it, `abcd1234._domainkey`, and the **Value**
   is the whole `abcd1234.dkim.amazonses.com`.
3. DMARC: GoDaddy already created a **TXT** record named `_dmarc` with the domain
   (`v=DMARC1; p=quarantine; …; rua=mailto:dmarc_rua@onsecureserver.net`). **Edit it;
   never add a second one**, because two DMARC records count as none. `p=quarantine`
   is right once SES signs the mail. Leave `rua=` as it is: reports go only to an
   address on another domain if that domain publishes permission for it (RFC 7489,
   7.1), which Gmail and most mailboxes don't, so a Gmail address there gets nothing.
   Point it at a DMARC report service if you want the reports.
4. Within about an hour the identity shows **Verified**. Only then set
   `EMAIL_FROM=Campus Crush <no-reply@campuscrush.cc>` in `deploy/.env` and
   recreate the API (`docker compose -f docker-compose.prod.yml up -d api`).
   Before that, SES refuses the address, so a single verified address has to
   stay in `EMAIL_FROM`.
5. Request production access as described above. With a verified domain the
   console's **Request production access** button works.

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
    "AllowedOrigins": ["https://campuscrush.cc"],
    "AllowedMethods": ["POST", "GET"],
    "AllowedHeaders": ["*"],
    "MaxAgeSeconds": 600
  }
]
```

That origin is `https://` plus your `SITE_DOMAIN` — the same value as
`CORS_ALLOWED_ORIGINS`. Photos are uploaded by the browser straight to S3, so
if this does not match, uploads fail with a CORS error while everything else
works.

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

Start in **Test mode** with `APP_ENV=staging`, and switch to live once a real
phone has paid on the deployed site.

**a. Keys.** With the dashboard in Test mode, generate an API key. The key id
(`rzp_test_…`) goes in `RAZORPAY_KEY_ID`, the secret in `RAZORPAY_KEY_SECRET`.

**b. Webhook.** In the dashboard's Webhooks settings, add one:

- **URL:** `https://campuscrush.cc/v1/payments/webhook` (your `SITE_DOMAIN`)
- **Secret:** `openssl rand -hex 32`; the same value goes in `RAZORPAY_WEBHOOK_SECRET`
- **Active events:** `payment.captured`

The webhook is the backstop. If a phone loses signal between paying and coming
back, Razorpay still tells the API, and the plan is granted anyway. Granting is
idempotent, so the webhook and the app's own confirmation never grant twice.

Razorpay sends each event's id in the `x-razorpay-event-id` header, not in the
body, and the API deduplicates on it. Anything but a 2xx counts as a failure:
Razorpay retries for 24 hours and then **turns the webhook off** and emails the
alert address. Before 2026-11-07 the API looked for the id in the body and
answered 400 to every real delivery, so if the webhook was saved before then,
check it in **Settings → Webhooks** and enable it again if it shows as disabled.
The first test-mode payment exercises it, and the API logs every delivery (`docker
compose -f docker-compose.prod.yml logs api | grep payments/webhook`): each should
show status 200. An event for an order this server doesn't know is answered 200 and
grants nothing.

Getting back from Checkout needs no dashboard setting. In a browser, Checkout
stays in a pop-up over the page. Inside the Android app it runs in redirect
mode, because a WebView can't keep a bank's page open in a pop-up: the student
goes to Razorpay and their bank, and Razorpay posts the signed result to
`/v1/payments/callback` on this same site, which sends them to their plan page
with the outcome.

**c. Going live.** Once Razorpay has activated the account:

1. Switch the dashboard to Live mode and generate live keys.
2. Add the webhook again with a new secret. Test and Live mode keep separate
   webhook lists, so the test one does nothing for live payments.
3. In `deploy/.env`: `APP_ENV=production`, the `rzp_live_` key id and secret,
   and the new webhook secret.
4. `docker compose -f docker-compose.prod.yml up -d` recreates the API with
   the new settings. If one is wrong, the API exits and names it (appendix).

## 10. Clone and configure **(shell)**

**If the repository is private**, give the server its own read-only key, so your
personal GitHub login never goes on it:

```bash
ssh-keygen -q -t ed25519 -f ~/.ssh/github_deploy -N "" -C campus-crush-server
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
ssh-keyscan -t ed25519 github.com >> ~/.ssh/known_hosts
cat ~/.ssh/github_deploy.pub
```

On GitHub, open the repository's **Settings → Deploy keys → Add deploy key**, paste
that public key, and leave **Allow write access** off.

**Download only what the server builds from.** This takes no history and skips
every folder the build doesn't use, leaving about 7 MB:

```bash
sudo mkdir -p /opt/campus-crush
sudo chown "$USER":"$USER" /opt/campus-crush
git clone --filter=blob:none --depth=1 --single-branch --branch main --sparse \
  git@github.com:OWNER/REPO.git /opt/campus-crush
cd /opt/campus-crush
git sparse-checkout set --no-cone \
  '/.gitignore' '/.gitattributes' '/deploy/' \
  '/backend/' '!/backend/tests/' '!/backend/openapi/' '!/backend/docker/' \
              '!/backend/scripts/' '!/backend/docker-compose.yml' '!/backend/*.md' \
  '/frontend/' '!/frontend/android/' '!/frontend/brand/' '!/frontend/scripts/' '!/frontend/*.md'
```

`git pull` works as usual after this. Keep `frontend/e2e`: the build type-checks it.
Then configure it:

```bash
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
value; `deploy/.env` is gitignored, and a test asserts that. Until Razorpay has
activated live payments, set `APP_ENV=staging` and use your test keys (step 9).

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
SITE=campuscrush.cc   # your SITE_DOMAIN

# The web app itself: index.html over TLS
curl -sI "https://$SITE/" | head -1

# A deep link must ALSO return the app, not a 404. This is the one that
# catches a missing SPA fallback.
curl -s -o /dev/null -w '%{http_code}\n' "https://$SITE/discover"   # 200

# The API behind the same origin
curl -s "https://$SITE/health/ready"
# {"status":"ready","checks":{"database":"ok","redis":"ok","realtime":"ok"}}

# http must redirect to https
curl -sI "http://$SITE/" | head -1

# Hashed assets must come back cacheable
asset=$(curl -s "https://$SITE/" | grep -o 'assets/index-[^"]*\.js' | head -1)
curl -sI "https://$SITE/$asset" | grep -i cache-control
# cache-control: public, max-age=31536000, immutable

# The database must NOT be reachable from the internet.
# Both must print "refused" (this form works in Git Bash on Windows, where
# there is no nc).
for p in 5432 6379; do
  (echo > /dev/tcp/"$SITE"/$p) 2>/dev/null \
    && echo "$p OPEN — stop and fix this" || echo "$p refused"
done

# The WebSocket must upgrade (101)
curl -i -N -H "Connection: Upgrade" -H "Upgrade: websocket" \
     -H "Sec-WebSocket-Version: 13" \
     -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
     -H "Origin: https://$SITE" \
     "https://$SITE/v1/realtime" | head -1
```

The WebSocket closes immediately without a session cookie — that is correct.
A `101` proves Caddy passes the upgrade through; anything else means the proxy
is in the way.

Then the only test that really counts: on a phone, sign up with a real
`@mitsgwl.ac.in` address and go all the way through — code by email, liveness,
ID card photo, profile, a photo upload, a swap, and a chat message with a
second account. That exercises SES, the live check, Rekognition moderation, S3
and the WebSocket in
the order a student will.

Then pay, once in the browser and once in the Android app (step 15): Profile →
Plan → Crush, pay by Netbanking with any bank, and choose **Success** on
Razorpay's test page. The plan page must say "Payment confirmed" and show the
date Crush runs until. Do it again choosing **Failure**: the page must say the
payment didn't go through, with nothing changed. In the dashboard, the webhook's
delivery log should show `payment.captured` answered with `200`.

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

**Encrypt what leaves the server.** On your own computer (not the server):

```bash
gpg --quick-generate-key "Campus Crush backups" default default never
gpg --armor --export "Campus Crush backups" > backup-key.asc
scp backup-key.asc ubuntu@campuscrush.cc:/opt/campus-crush/deploy/
```

then `BACKUP_ENCRYPT_TO=backup-key.asc` in `deploy/.env`. The bucket now holds
only `.sql.gz.gpg` files that the private key, which never touches the server,
can open (`gpg --decrypt <file>.gpg > <file>`). Keep that key and its passphrase
in a password manager: without it the offsite copies are unreadable to you too.

Three things only the AWS console can do, each worth doing once:

- **A backup-only IAM user**: `s3:PutObject` on `<bucket>/postgres/*` and nothing
  else; its keys go in `BACKUP_ACCESS_KEY_ID` / `BACKUP_SECRET_ACCESS_KEY`. The
  API's own keys then never touch the backups.
- **A lifecycle rule** on the backup bucket that deletes objects after, say, 35
  days, so a deleted account doesn't live on in the bucket for ever (the privacy
  page should then say how long backups are kept).
- **Versioning on the media bucket**, so a photo deleted by mistake (or by an
  attacker with the API's keys) can be brought back for as long as the rule
  you set keeps old versions. Photos are not in the database dump.

**Prove a backup restores, without touching the live database:**

```bash
bash /opt/campus-crush/deploy/restore-check.sh   # the newest dump
```

It restores into a throwaway PostgreSQL with no network, checks the tables and
the migration, prints a few counts and removes it. Run it after any change to
`backup.sh`, and monthly.

**Be told when something needs you.** `deploy/watchdog.sh` checks, every five
minutes, that the site answers ready from outside, that no service is down or
unhealthy, the disk, Valkey's memory and last night's backup, and emails
`ALERT_EMAIL` (set it in `deploy/.env`) through SES:

```cron
*/5 * * * * bash /opt/campus-crush/deploy/watchdog.sh >> /var/log/campus-crush-watchdog.log 2>&1
```

The real restore, when you need one (this replaces the live data):

```bash
cd /opt/campus-crush/deploy
./backup.sh                                     # take one
docker compose -f docker-compose.prod.yml stop api
gunzip -c backups/<newest>.sql.gz \
  | docker compose -f docker-compose.prod.yml exec -T postgres \
      psql -U campus_crush -d campus_crush
docker compose -f docker-compose.prod.yml start api
curl -s https://campuscrush.cc/health/ready   # your SITE_DOMAIN
```

A backup you have never restored is a guess. Put a reminder in your calendar to
repeat this every few months.

## 14. The web app is already running — and moving it to a CDN later

Step 11 published it. The `web` service builds the React app with the
frontend's own Dockerfile and leaves it in a volume; Caddy serves that at `/`
and proxies `/v1/*` and `/health/*` to the API. There is nothing else to deploy
and nothing to configure — `VITE_API_ORIGIN` stays empty, so the bundle calls
`/v1` on whatever host served it.

That is the arrangement to launch on: no second provider, no purchased domain,
and a first-party session cookie in every browser.

### Later: the frontend on a CDN

Worth doing when students are far from Mumbai, or the box's bandwidth starts to
matter. It is a configuration change, not a rewrite.

**Use Cloudflare Pages rather than Vercel's free plan.** Vercel's Hobby plan is
limited to non-commercial use, and taking payment from visitors is on their list
of what that excludes — Crush and Crush+ are exactly that, and their terms let
them disable a Hobby deployment with or without notice. Cloudflare Pages permits
commercial use, does not meter static bandwidth, and allows 500 builds a month.
This build is 50 files totalling 5.4 MB, against limits of 20,000 files and
25 MiB each.

1. Serve the app from `app.yourdomain.com` and the API from
   `api.yourdomain.com` — **both under one registrable domain**, which keeps
   them same-site so `SESSION_COOKIE_SAMESITE` stays `lax`. A bare
   `*.pages.dev` would make the session a third-party cookie, and iPhones would
   not stay signed in.
2. In Cloudflare Pages: root directory `frontend`, build command
   `npm run build`, output `dist`, and
   `VITE_API_ORIGIN=https://api.yourdomain.com`. The app builds its WebSocket
   URL from that same variable (`realtimeUrl()` in
   `src/services/realtime/RealtimeClient.ts`), so the API calls and the socket
   both go to Caddy, which does proxy upgrades — step 12 proves it with a `101`.
3. Give Pages an SPA fallback of its own: a file `frontend/public/_redirects`
   containing `/* /index.html 200`. Vite copies `public/` into `dist/`, and the
   same file works on Netlify. (Caddy does this with `try_files`, which is why
   there is no such file today.)
4. Set `SITE_DOMAIN=api.yourdomain.com` and
   `CORS_ALLOWED_ORIGINS=https://app.yourdomain.com` in `deploy/.env`, change
   the bucket CORS rule from step 8 to that same origin, and restart. Caddy's
   static handler then simply stops being used.

An origin missing from `CORS_ALLOWED_ORIGINS` does not break browsing — it
refuses every POST, which reads as "You can't do that" when someone signs out.
That exact failure is written up in `docs/06-ideas-and-backlog/OPEN_ITEMS.md` item 3.

**Preview deployments cannot sign in.** Each gets its own hostname, which is
neither in `CORS_ALLOWED_ORIGINS` nor same-site to the cookie, so browsing
works and every write answers 403. Treat them as build checks, and test
signed-in behaviour locally and on production.

## 15. The Android app **(your computer, then shell)**

The APK is a window onto the site: it opens `https://<SITE_DOMAIN>`
(`frontend/capacitor.config.ts`), so every deploy reaches it without a new APK.
Build a new one only when something native changes (the icon, the name, a
permission, anything in `frontend/android/`) or the domain does.

iPhones can't install an APK. The frontend now includes a Capacitor iOS project
that loads the same first-party production site and API. Prepare and run it on a
Mac with Xcode by following `frontend/IOS_APP_STORE_READINESS.md`. An Apple
Developer Program membership, iOS testing, and App Store review work are still
needed before students can download it from the App Store. Until a listing is
approved, the landing page directs iPhone users to Safari's Share → **Add to
Home Screen**, which opens the site full screen with its own icon.

**a. The signing key: make it once, and never lose it.** Android only installs
an update signed with the same key as the app already on the phone. Lose the
key and every student has to uninstall and reinstall. In `frontend/android/`:

```bash
keytool -genkeypair -v -keystore campus-crush-release.jks -alias campuscrush \
  -keyalg RSA -keysize 4096 -validity 10000
```

`keytool` comes with the JDK (Android Studio bundles one in `jbr/bin`). It asks
for a password and a name. Then create `frontend/android/keystore.properties`:

```properties
storeFile=campus-crush-release.jks
storePassword=<that password>
keyAlias=campuscrush
keyPassword=<that password>
```

Git ignores both files. Back up the `.jks` file and its password together,
somewhere other than this computer.

**b. Build it.** You need a JDK 21 and the Android SDK (Android Studio installs
both). Set `JAVA_HOME` to the JDK, and `ANDROID_HOME` to the SDK (Android
Studio → Settings → Android SDK shows the path). Then, in `frontend/`:

```bash
npm ci
CAP_SERVER_URL=https://campuscrush.cc npm run android:build -- release
```

In PowerShell, set the variable first:
`$env:CAP_SERVER_URL="https://campuscrush.cc"; npm run android:build -- release`.

The script refuses a release build over plain http or without
`keystore.properties`. The APK lands in
`frontend/android/app/build/outputs/apk/release/app-release.apk`. It's about
4 MB and installs on Android 7 and newer.

**c. Publish it.** Copy it to the server under the name the site links to:

```bash
scp frontend/android/app/build/outputs/apk/release/app-release.apk \
    ubuntu@campuscrush.cc:/opt/campus-crush/deploy/downloads/campus-crush.apk
```

Then publish its checksum beside it, so anyone can check the file they
downloaded is the file you built:

```bash
ssh ubuntu@campuscrush.cc   'cd /opt/campus-crush/deploy/downloads && sha256sum campus-crush.apk > campus-crush.apk.sha256'
```

Nothing needs restarting. Check it from your computer:

```bash
curl -sI https://campuscrush.cc/downloads/campus-crush.apk | grep -i content-type
# content-type: application/vnd.android.package-archive
```

The signing certificate's own fingerprint never changes between releases, which
is what actually proves an app is yours (Android refuses an update signed with
any other key). Help states it, from `frontend/src/config/app.ts`. Read it from
a built APK with:

```bash
apksigner verify --print-certs app-release.apk | grep "SHA-256 digest"
```

Once it answers, Android phones see **Get the Android app** on the landing page;
until then they see no link at all. Chrome asks the student to confirm the
download, then Android asks them to allow installs from Chrome. Both are normal
for an app from outside the Play Store, and the page says so under the link.

**d. Every later APK.** Raise `versionCode` (and `versionName`) in
`frontend/android/app/build.gradle`, build, and copy it over the same file.
Android installs it over the old app because the key matches and the version
is higher.

Then tell the site, so students are offered the new app instead of waiting to
hear about it from you. In `frontend/src/config/app.ts`, set
`LATEST_APK_VERSION_CODE` and `LATEST_APK_VERSION_NAME` to what you just built,
and deploy. Anyone whose app is older sees a bar above the tabs offering it;
tapping Update hands the download to their browser, and the install keeps them
signed in.

**Order matters: copy the APK to the server first, deploy second.** The site
sends everyone to `/downloads/campus-crush.apk`, so if it announces a version
that isn't there yet, students download the one they already have. The release
build refuses to run if `build.gradle` and `app.ts` disagree, which catches the
pair drifting, but nothing can check that the file reached the server — do that
yourself with `curl -I https://campuscrush.cc/downloads/campus-crush.apk`.

The app says which version it is by adding `CampusCrush/<versionCode>` to its
user agent, which `frontend/capacitor.config.ts` reads straight out of
`build.gradle`. Versions up to 5 said nothing, and are taken to be 5.

### Turning the content security policy on

`deploy/Caddyfile` sends the policy as **Content-Security-Policy-Report-Only**.
It names every outside service the app uses, and blocking one by mistake breaks
that feature with nothing in the logs to say why. Razorpay Checkout cannot be
tried from a browser on a laptop: it needs live keys. The live check is all
this site's own (its face model's WebAssembly needs `'wasm-unsafe-eval'`), but
try it on a real phone too.

So prove it first, then enforce it:

1. On a phone with the app installed, sign up as a new student (the live check
   and a photo upload), and buy a plan once live keys are in.
2. Read what the policy would have blocked. Browsers report each violation to
   the API, which logs one line per report (the directive, what was blocked,
   which page; never a full URL):

   ```bash
   docker compose -f docker-compose.prod.yml logs api --since 168h | grep csp_violation
   ```

   With the phone connected by USB, `chrome://inspect` on a computer shows the
   same in that WebView's console, as lines beginning *"[Report Only] Refused
   to…"*.
3. Add whatever it names to the matching directive, or decide it isn't needed.
4. When a full sign-up and a payment produce no such line, rename the header to
   `Content-Security-Policy` and restart Caddy.

Leave it in Report-Only rather than enforcing it untested: an unproven policy is
worse than none, because it fails in the one place nobody is watching.

## 16. Routine operations **(shell)**

```bash
cd /opt/campus-crush/deploy

# Deploy a new version
git pull && docker compose -f docker-compose.prod.yml up -d --build

# ...and if the Caddyfile changed, restart Caddy (see below)
docker compose -f docker-compose.prod.yml restart caddy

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

### Payments on test keys

On Razorpay **test** keys (`APP_ENV=staging`) only the accounts in
`PAYMENT_TESTERS` can check out; everyone else is told payments open soon.
Razorpay's test cards are public, so without this anyone could "buy" a plan
for nothing. Add or change testers with one line in `deploy/.env`, then restart
the API:

```bash
PAYMENT_TESTERS=you@yourcollege.edu,friend@yourcollege.edu
docker compose -f docker-compose.prod.yml up -d api
```

Going live (`APP_ENV=production` with `rzp_live_…` keys) opens checkout to
everyone and ignores the list. Each confirmed payment sends the student a
confirmation email (`app/modules/payments/emails.py`).

### The operator console

`https://campuscrush.cc/admin` sits behind two locks. The browser asks for a
password first (user `operator`), and only then does the console ask for your
operator address and the 6-digit code from your authenticator app. Without the
first lock, anyone who found `/admin` could enter five wrong codes and keep you
out for 15 minutes at a time; with it, a stranger never reaches the code form.

```bash
# Once, and again whenever you want a new password (it is shown once; only the
# hash is kept). Until you run it, the console is shut.
/opt/campus-crush/deploy/admin-gate.sh

# One operator account per person (the second lock). The secret is shown once:
# add it to Google Authenticator straight away.
docker compose -f docker-compose.prod.yml exec api python -m app.cli admin create --email you@yourmail.com --role admin
docker compose -f docker-compose.prod.yml exec api python -m app.cli admin list
docker compose -f docker-compose.prod.yml exec api python -m app.cli admin revoke --email old@yourmail.com
```

Every server command above keeps working whatever happens at the website, so a
locked console never locks you out of running the service.

**A changed Caddyfile needs `restart caddy`, not `caddy reload`.** The file is
bind-mounted on its own, and `git pull` replaces it with a new file, so the running
container keeps reading the old one: a reload re-reads stale config and reports
success (found 2026-11-08, when an HTTP/3 change seemed to deploy and hadn't).
A restart mounts the new file. The site is down for about a second.

That one `up -d --build` rebuilds both halves: the API image and the web app,
which the `web` service republishes into the volume Caddy serves. Migrations
run automatically on every start, so a deploy that adds one needs nothing
extra. Two containers starting at once take turns: the second waits for the
first (a lock `backend/migrations/env.py` holds on its connection, so it lasts
through an index built `CONCURRENTLY`), then finds nothing left to do.

---

## 17. PostgreSQL settings and query statistics **(shell)**

`docker-compose.prod.yml` gives PostgreSQL 4 GB and settings for this server
(the comments beside each say why). The first deploy that carries them restarts
PostgreSQL once: expect 10 to 30 seconds of "try again" in the app. Do it at a
quiet hour.

```bash
cd /opt/campus-crush/deploy
./backup.sh
df -h /                      # at least 10 GB free (up to 4 GB of it is write-ahead log)
git -C /opt/campus-crush pull
docker compose -f docker-compose.prod.yml up -d postgres
docker compose -f docker-compose.prod.yml logs --tail 30 postgres
docker compose -f docker-compose.prod.yml ps       # postgres: healthy
# The settings took:
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush \
  -c "SHOW shared_buffers" -c "SHOW jit" -c "SHOW max_connections"   # 1GB, off, 60
# Then the API, which brings the new indexes (below):
docker compose -f docker-compose.prod.yml up -d --build
```

If PostgreSQL does not become healthy, take the settings back (next block) and
run `up -d postgres` again. The data is untouched either way.

Then, once, turn on the query statistics the settings load:

```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush \
  -c "CREATE EXTENSION IF NOT EXISTS pg_stat_statements"
# A few days later, where the time goes (statements only, values already replaced by $1, $2...):
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush -c \
  "SELECT calls, round(total_exec_time) AS total_ms, round(mean_exec_time::numeric, 1) AS mean_ms, left(query, 120) FROM pg_stat_statements ORDER BY total_exec_time DESC LIMIT 25"
```

Slow statements (over half a second) and lock waits go to the PostgreSQL log
with their text only, never their values.

**Indexes need nothing by hand.** They arrive as a migration the API runs as it
starts, built `CONCURRENTLY` so nothing waits while they build. If the API is
stopped part way, the next start drops any index left half built and builds it
again. To check none is left broken (prints nothing when all is well):

```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush \
  -c "SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid"
```

**To take the settings back:** in `docker-compose.prod.yml`, delete the
postgres service's `shm_size:` line and its whole `command:` block, set its
memory limit back to `3g` (or `git revert` the commit that added them), then:

```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush \
  -c "DROP EXTENSION IF EXISTS pg_stat_statements"
docker compose -f docker-compose.prod.yml up -d postgres
```

**Rolling the API back past migration 0047, and forward again.** Migration 0047
adds `profiles.has_ready_photo`, which Discover reads and which the API keeps
in step whenever a profile's photos change. An older API image doesn't know the
column: if it runs for a while against the new database (the usual rollback,
which leaves the database alone), profiles onboarded in that time keep the
column's default of false and stay out of Discover until they next change their
photos, and a profile whose photos were all removed keeps a true it no longer
has. After rolling forward again, put the column right once. It changes only the
rows that are wrong, and can be run as often as you like:

```bash
docker compose -f docker-compose.prod.yml exec postgres psql -U campus_crush -d campus_crush -c \
  "UPDATE profiles SET has_ready_photo = NOT has_ready_photo WHERE has_ready_photo IS DISTINCT FROM EXISTS (SELECT 1 FROM profile_photos JOIN media_assets ON media_assets.id = profile_photos.media_asset_id WHERE profile_photos.user_id = profiles.user_id AND media_assets.status = 'ready')"
```

The other way round, a rollback that also takes the database back
(`alembic downgrade 9c4e1a7b3d52`, which drops 0047 and 0046's indexes) needs
nothing afterwards: going forward runs 0046 and 0047 again, backfill included.

---

## Appendix: what production refuses, and why

`APP_ENV=production` validates its configuration before serving anything and
exits with a message naming the variable. The checks live in
`_validate_for_environment` in `backend/app/core/config.py`. `APP_ENV=staging`
runs every one of them too, except that it accepts Razorpay test keys.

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
| A key that isn't `rzp_live_` (production only), the shipped placeholder keys, or payment secrets under 20 characters | A test key would grant plans for payments that never happened |
| `RAZORPAY_SIMULATE_LOCAL=true` | It skips Razorpay and its signature check, so anyone could grant themselves a plan |

Each of these has cost somebody a production incident somewhere. The API
failing to start is the cheapest possible version of that.
