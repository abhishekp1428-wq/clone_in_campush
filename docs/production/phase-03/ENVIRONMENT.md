# Environment variable reference (maintained)

Validated at startup by `backend/app/core/config.py`. A missing required variable, or an invalid value, stops the API with an error that names the variable (never its value).

Legend: **R** = required, **S** = secret (AWS Secrets Manager in staging/production), **P** = phase that introduced it.

## Backend

### Application (P1)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `APP_ENV` | ✔ | | — | `local`, `test`, `development`, `staging`, `production` |
| `APP_NAME` | | | `campus-crush-api` | |
| `APP_VERSION` | | | `0.1.0` | Set by CI to the release version |
| `LOG_LEVEL` | | | `INFO` | `DEBUG`/`INFO`/`WARNING`/`ERROR` |
| `LOG_FORMAT` | | | `console` (local) / `json` | |
| `DOCS_ENABLED` | | | on except production | |
| `REQUEST_MAX_BODY_BYTES` | | | `1048576` | 1 KB – 10 MB |
| `CORS_ALLOWED_ORIGINS` | | | empty | Comma-separated exact origins, no `*`; https only in staging/production |

### Database (P1)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `DATABASE_URL` | ✔ | ✔ | — | `postgresql+asyncpg://…`; staging/production must include `?ssl=require` or `?ssl=verify-full` |
| `DATABASE_POOL_SIZE` | | | `10` | 1–100 |
| `DATABASE_MAX_OVERFLOW` | | | `5` | |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | | | `5` | |
| `DATABASE_ECHO` | | | `false` | Refused in staging/production |

### Redis / Valkey (P1)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `REDIS_URL` | ✔ | ✔ | — | `redis://` or `rediss://`; staging/production must use `rediss://` |
| `REDIS_TIMEOUT_SECONDS` | | | `2` | |

### Authentication (P4)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `AUTH_SECRET` | ✔ | ✔ | — | ≥ 32 characters; staging/production ≥ 48 random characters and not a placeholder (no `local`, `change-me`, `test`). HMAC key for sign-in codes and IP hashes |
| `AUTH_OTP_TTL_SECONDS` | | | `600` | 60–1800 |
| `AUTH_OTP_MAX_ATTEMPTS` | | | `5` | 1–10 wrong codes per challenge (across resends) |
| `AUTH_OTP_RESEND_COOLDOWN_SECONDS` | | | `30` | 10–300 |
| `AUTH_OTP_MAX_SENDS` | | | `5` | 1–10 emails per challenge |
| `AUTH_OTP_EMAIL_LIMIT` | | | `5` | Code requests per email per window |
| `AUTH_OTP_IP_LIMIT` | | | `30` | Code requests (and resends) per IP per window |
| `AUTH_VERIFY_IP_LIMIT` | | | `60` | Code checks (and Google sign-ins) per IP per window |
| `AUTH_RATE_WINDOW_SECONDS` | | | `900` | 60–86400 |
| `SESSION_TTL_DAYS` | | | `30` | 1–90; sliding (activity renews it, at most daily) |
| `SESSION_COOKIE_NAME` | | | `cc_session` | `[A-Za-z0-9_-]{1,32}` |
| `SESSION_COOKIE_SECURE` | | | on in staging/production | `false` is refused in staging/production |
| `SESSION_COOKIE_DOMAIN` | | | empty (host-only) | Leave empty unless the app spans subdomains |

### Email (P4)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `EMAIL_TRANSPORT` | | | `smtp` | `smtp` or `ses`; staging/production **must** be `ses` |
| `EMAIL_FROM` | | | `Campus Crush <no-reply@campuscrush.local>` | A verified SES identity when deployed (MW-010) |
| `SMTP_HOST` / `SMTP_PORT` | | | `localhost` / `1025` | Mailpit locally |
| `SMTP_USERNAME` / `SMTP_PASSWORD` | | password ✔ | empty | Only for an authenticated SMTP relay |
| `SMTP_STARTTLS` | | | `false` | |
| `SES_REGION` | when `ses` | | empty | e.g. `ap-south-1`; credentials come from the ECS task role (no keys) |
| `SES_CONFIGURATION_SET` | | | empty | For bounce/complaint event publishing (MW-011) |

### Google sign-in (P4)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `GOOGLE_CLIENT_ID` | | | empty (Google sign-in hidden) | OAuth 2.0 **web** client id; public (served to the app by `/v1/meta/client-config`). No client secret is used |

### Process (read by Uvicorn, not by the app) (P4)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `FORWARDED_ALLOW_IPS` | ✔ deployed | | `127.0.0.1` (image default) | The VPC CIDR of the load balancer, e.g. `10.0.0.0/16`. **Never `*`**: the client could then choose the IP used for rate limits (MW-014) |

### Human verification (P6)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `LIVENESS_PROVIDER` | ✔ deployed | | `local_dev` | `aws_rekognition` or `local_dev`; **`local_dev` is refused outside `local` and `test`** |
| `LIVENESS_REGION` | with Rekognition | | empty | A Face Liveness region, e.g. `ap-south-1` |
| `LIVENESS_CLIENT_ROLE_ARN` | with Rekognition | | empty | `arn:aws:iam::<account>:role/<name>`; the role the browser's 15-minute credentials come from (MW-018) |
| `LIVENESS_CONFIDENCE_THRESHOLD` | | | `80` | 50–100 |
| `LIVENESS_ATTEMPT_LIMIT` / `LIVENESS_ATTEMPT_WINDOW_SECONDS` | | | `10` / `86400` | Checks a student may start per window |

### Profiles (P7)

| Variable | R | S | Default | Rules |
|---|---|---|---|---|
| `FIELD_ENCRYPTION_KEYS` | ✔ | ✔ | — | `id:secret` pairs, comma-separated, first one active; each secret ≥ 32 characters (deployed: ≥ 43 random, no placeholder markers). Encrypts red flags in own words and onboarding drafts (MW-021) |

*(Phases 8–10 add their groups below.)*

## Frontend (build time, all public)

| Variable | Default | Notes |
|---|---|---|
| `VITE_API_ORIGIN` | empty (same origin) | Only when the API is on another origin |
| `DEV_API_TARGET` | `http://localhost:8000` | Dev/preview proxy target only |

## Tests

| Variable | Default |
|---|---|
| `TEST_DATABASE_URL` | local `campus_crush_test` |
| `TEST_REDIS_URL` | `redis://localhost:6379/15` |
| `TEST_SMTP_HOST` / `TEST_SMTP_PORT` | `localhost` / `1025` (Mailpit) |
| `TEST_MAILPIT_API` | `http://localhost:8025/api/v1` |
| `E2E_DATABASE_URL` | local `campus_crush_e2e` (Playwright's API) |
| `E2E_REDIS_URL` | `redis://localhost:6379/14` |
| `E2E_MAILPIT_API` | `http://localhost:8025/api/v1` |
