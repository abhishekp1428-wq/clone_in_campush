# Environments

| Aspect | local | development | staging | production |
|---|---|---|---|---|
| Purpose | A developer's machine | Shared integration environment (auto-deploy from `main`) | Release candidates, E2E, load and security tests | Real students |
| Where | Docker Compose + Uvicorn `--reload` + Vite dev server | AWS (smaller sizes) | AWS, production topology at smaller scale | AWS, separate account recommended |
| Config source | `backend/.env` (gitignored) | ECS task definition + Secrets Manager | same | same |
| PostgreSQL | Container `postgres:17` | RDS | RDS (Multi-AZ optional) | RDS Multi-AZ, PITR |
| TLS to PostgreSQL | not required | not required (recommended) | **required** (`?ssl=`) | **required** |
| Redis-compatible | Container Valkey 8 | ElastiCache | ElastiCache, TLS | ElastiCache, TLS |
| TLS to Redis | not required | not required | **required** (`rediss://`) | **required** |
| Email (Phase 4) | Mailpit (captures everything) | SES sandbox (verified recipients only) | SES production access | SES production access |
| Object storage (Phase 8) | RustFS container | S3 bucket | S3 bucket + CDN | S3 bucket + CDN |
| Liveness (Phase 6) | explicit local development provider | Rekognition | Rekognition | Rekognition |
| API docs (`/docs`) | on | on | on | **off** |
| Logs | console | JSON | JSON | JSON |
| HSTS | no | no | yes | yes |
| Dev seed data | allowed | allowed | **refused** | **refused** |
| Data | fake | fake | synthetic only; never copies of production | real |

Rules enforced by code (startup validation), not by convention:
- TLS to Redis and PostgreSQL.
- https CORS origins.
- No SQL echo in staging/production.
- Dev seed refused outside local/development.
- Local-only providers (introduced in later phases) refused in staging/production.
