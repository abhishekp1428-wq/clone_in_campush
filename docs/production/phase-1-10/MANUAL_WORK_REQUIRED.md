# Manual work required (Phases 1–10)

External setup that code can't do. Everything here is **not needed for local development**: local work uses Docker Compose services (PostgreSQL, Valkey, Mailpit, RustFS) and explicit local-only providers.

**No secret values appear in this file.** "Secret" means the value goes into AWS Secrets Manager (or the CI secret store), never into Git.

Status values: `OPEN`, `DONE`, `N/A`.

| TASK ID | PHASE | SERVICE / PROVIDER | WHY IT IS NEEDED | WHERE TO DO IT | WHAT VALUE / CONFIGURATION | ENVIRONMENT | SECRET? | EXPECTED RESULT | HOW TO VERIFY | BLOCKS | STATUS |
|---|---|---|---|---|---|---|---|---|---|---|---|
| MW-001 | 1 | Amazon ECR | Store the API image built from `backend/Dockerfile` | AWS console → ECR → Create repository (`campus-crush-api`), scan on push, immutable tags | Repository URI → used by CI (MW-008) | staging, production | no | Image pushed by CI | `aws ecr describe-images --repository-name campus-crush-api` lists the tag | Staging deploy | OPEN |
| MW-002 | 1 | Amazon RDS for PostgreSQL 17 | System of record | AWS console → RDS → Create database (PostgreSQL 17, Multi-AZ for production, encryption on, automated backups ≥ 7 days, private subnets, no public access) | `DATABASE_URL` = `postgresql+asyncpg://<user>:<password>@<endpoint>:5432/<db>` | staging, production | **yes** | API can connect; migrations apply | `GET /health/ready` shows `database: ok`; `alembic upgrade head` succeeds from the deploy job | Staging deploy | OPEN |
| MW-003 | 1 | Amazon ElastiCache (Valkey) | Rate limits and short-lived counters | AWS console → ElastiCache → Valkey, in-transit encryption **on**, AUTH token or IAM auth, private subnets | `REDIS_URL` = `rediss://…` (TLS is enforced by config validation) | staging, production | **yes** (auth token) | API reaches Valkey over TLS | `/health/ready` shows `redis: ok` | Staging deploy | OPEN |
| MW-004 | 1 | Amazon ECS on Fargate + Application Load Balancer | Run the API container | ECS service (2+ tasks in production), ALB target group health check path **`/health/ready`**, deregistration delay ≥ 25 s (the image stops gracefully within 20 s), HTTPS listener | Task definition env vars from Phase 3 ENVIRONMENT.md; secrets from Secrets Manager (MW-006) | staging, production | env: mixed | Healthy targets | Target group shows healthy; `curl https://<app>/health/live` → `{"status":"ok"}` | Staging deploy | OPEN |
| MW-005 | 1 | Amazon CloudFront (+ Route 53) | Serve the SPA and route `/v1/*` and `/health/*` to the ALB on **the same domain**, which keeps the session cookie first-party | CloudFront distribution: default origin = S3 (SPA), behaviour `/v1/*` → ALB origin (all methods, forward cookies and the `Idempotency-Key` / `X-Request-ID` headers, caching disabled) | App domain (MW-007) | staging, production | no | App and API share an origin | Browser devtools: `/v1/auth/session` request goes to the app domain and receives the cookie | Staging deploy | OPEN |

| MW-006 | 2 | RDS PostgreSQL roles | Least privilege: the running API must not be able to alter the schema | `psql` as the RDS master user, once per environment: create role `campus_crush_migrator` (owner of `public` and `private` objects) and `campus_crush_app` (USAGE on both schemas, SELECT/INSERT/UPDATE/DELETE on all tables, default privileges for future tables) | Two connection strings: `DATABASE_URL` (app role) for the API task, and a migrator URL for the one-off migration task | staging, production | **yes** | The API runs DML only; migrations run as the owner | As the app role: `CREATE TABLE x(i int)` fails; `alembic upgrade head` succeeds as the migrator | Staging deploy | OPEN |

*(Later phases append rows below; see each phase's `MANUAL_SETUP.md`.)*
