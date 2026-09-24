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

*(Phases 4–10 add their groups below.)*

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
