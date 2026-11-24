# Phase 3 manual setup

Local: `copy backend\.env.example backend\.env` (the defaults work with `docker compose up -d`).

| Task | Summary (details in [MANUAL_WORK_REQUIRED.md](../phase-1-10/MANUAL_WORK_REQUIRED.md)) |
|---|---|
| MW-007 | AWS Secrets Manager secrets per environment + task role permission to read them |
| MW-008 | GitHub: enable Actions, create `staging`/`production` environments with required reviewers, OIDC deploy role in AWS |
| MW-009 | Domain, DNS (Route 53) and TLS certificates (ACM, including us-east-1 for CloudFront) |
