# Phase 1 manual setup

Local development needs nothing beyond Docker Desktop and `uv` (see `backend/README.md`).

Manual work for deployed environments is tracked in [../phase-1-10/MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md).

| Task | Summary |
|---|---|
| MW-001 | Container registry (Amazon ECR) for the API image |
| MW-002 | Managed PostgreSQL (RDS) per environment |
| MW-003 | Managed Valkey/Redis with TLS (ElastiCache) per environment |
| MW-004 | Runtime for the API container (ECS Fargate) behind an HTTPS load balancer with health checks on `/health/ready` |
| MW-005 | CDN routing of `/v1/*` to the API on the app's domain (same-origin API) |
