# Environment reference (Phase 1 variables)

The complete, current reference is maintained in [Phase 3 ENVIRONMENT.md](../phase-03/ENVIRONMENT.md) as later phases add variables. This page lists what the foundation reads.

All values are validated at startup (`app/core/config.py`). Invalid or missing required values stop the process with an error naming the variable.

| Variable | Required | Default | Secret | Notes |
|---|---|---|---|---|
| `APP_ENV` | **yes** | — | no | `local`, `test`, `development`, `staging`, `production` |
| `APP_NAME` | no | `campus-crush-api` | no | Logs and DB `application_name` |
| `APP_VERSION` | no | `0.1.0` | no | Reported in OpenAPI and startup log |
| `LOG_LEVEL` | no | `INFO` | no | `DEBUG`, `INFO`, `WARNING`, `ERROR` |
| `LOG_FORMAT` | no | `console` locally, `json` elsewhere | no | |
| `DOCS_ENABLED` | no | on except in production | no | Swagger/OpenAPI routes |
| `REQUEST_MAX_BODY_BYTES` | no | `1048576` | no | 1 KB–10 MB |
| `CORS_ALLOWED_ORIGINS` | no | empty | no | Comma-separated `scheme://host[:port]`. `*` is rejected; staging/production require `https://` |
| `DATABASE_URL` | **yes** | — | **yes** | `postgresql+asyncpg://…` only |
| `DATABASE_POOL_SIZE` | no | `10` | no | 1–100 |
| `DATABASE_MAX_OVERFLOW` | no | `5` | no | |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | no | `5` | no | |
| `DATABASE_ECHO` | no | `false` | no | Forbidden outside local |
| `REDIS_URL` | **yes** | — | **yes** (may embed a password) | `redis://` or `rediss://`; staging/production require `rediss://` (TLS) |
| `REDIS_TIMEOUT_SECONDS` | no | `2` | no | |

Frontend (build time):

| Variable | Default | Notes |
|---|---|---|
| `VITE_API_ORIGIN` | empty (same origin) | Only if the API is served from another origin |
| `DEV_API_TARGET` (Vite dev/preview only) | `http://localhost:8000` | Where the dev proxy sends `/v1` and `/health` |
