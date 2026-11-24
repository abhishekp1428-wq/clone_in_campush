# 16 · Infrastructure and Deployment Audit

> **Status: historical.** A snapshot of the repository on 2026-09-24, when it was a frontend-only prototype with no backend. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

> Phase 0 · audit date 2026-09-24 · labels per [00](00_EXECUTIVE_SUMMARY.md#evidence-labels).

## 1. Current state (VERIFIED)

| Item | Finding |
|---|---|
| Hosting | **None configured.** The app builds to static files (`npm run build` → `frontend/dist/`, gitignored) and runs locally with `npm run dev` (Vite, :5173) or `npm run preview`. It was previewed on the LAN during development |
| Containers | No Dockerfile, no compose |
| IaC | None (no Terraform, CDK, CloudFormation, SAM, Serverless) |
| CI/CD | None (no `.github/workflows`, no other CI config) |
| Environments | One implicit environment (a developer machine). No dev/staging/prod separation, no env files |
| Domains / TLS | None |
| Build | Vite 8 (Rolldown) with manual code-split groups (`react`, `app-vendor`, `vendor`); the landing and app screens are separate lazy chunks; fonts self-hosted |
| Observability | None (no logging, metrics, tracing, RUM, error tracking) |
| Backups / DR | Not applicable (no server data); **user data lives only in each browser's localStorage and is lost with it** |
| Runtime requirements | Node ≥ 20.19 (`package.json` engines) for building |

**Conclusion:** there is nothing to deploy except a static SPA, and there is no pipeline to deploy even that reproducibly (Definition of Done items "staging exists" and "production deployment is reproducible" are MISSING).

## 2. Target deployment (PROPOSED, AWS, region ap-south-1 Mumbai)

Region rationale:
- Users are in India.
- Rekognition Face Liveness is available in ap-south-1 (VERIFIED in research).
- A Mumbai Cognito pool can send through SES in Mumbai (VERIFIED, Cognito SES Region table).
- DPDP does not impose a general localisation mandate; the Rules mention government-directed restrictions for Significant Data Fiduciaries (VERIFIED, PIB). Keeping data in India is still the conservative default (INFERRED).

```mermaid
flowchart TB
  subgraph Edge["Edge (PROPOSED)"]
    R53["Route 53"] --> CF["CloudFront + WAF<br/>security headers policy"]
  end
  CF -->|"/ (SPA)"| S3W[("S3: web assets<br/>(OAC, versioned)")]
  CF -->|"/media/*"| S3M[("S3: media variants<br/>(OAC, private)")]
  CF -->|"/v1/*, /socket.io/*"| ALB["Application Load Balancer<br/>(HTTPS, WebSocket)"]
  subgraph VPC["VPC (private subnets)"]
    ALB --> API["ECS Fargate: API service<br/>NestJS + Fastify + Socket.IO<br/>(auto-scaling, ≥2 tasks, multi-AZ)"]
    API --> RDS[("RDS PostgreSQL<br/>Multi-AZ, encrypted, PITR")]
    API --> REDIS[("ElastiCache Redis/Valkey<br/>presence, adapter, rate limits, BullMQ")]
    WK["ECS Fargate: workers<br/>(media, notifications, webhooks, expiry, erasure)"] --> RDS
    WK --> REDIS
    API --> SQS["SQS (optional) / BullMQ queues"]
    SQS --> WK
  end
  API --> COG["Amazon Cognito (Essentials)"]
  COG --> SES["Amazon SES (production access)"]
  WK --> SES
  API --> REK["Rekognition Face Liveness"]
  WK --> REKM["Rekognition moderation (optional)"]
  WK --> S3M
  API --> SM["Secrets Manager / SSM"]
  API --> OBS["CloudWatch + OTel (ADOT)"]
  WK --> OBS
  RZ["Razorpay"] -->|"webhooks"| CF
```

### 2.1 Environments

| Environment | Purpose | Data | Providers | Notes |
|---|---|---|---|---|
| local | Development | Docker Postgres + Redis (TARGET); seeded fake data **allowed here only** | Cognito dev pool or a local auth stub **only in local**; Razorpay test mode | The current mocks can become explicit dev adapters behind a flag that production builds exclude |
| dev (cloud) | Integration | Synthetic | Sandbox or test modes | Auto-deploy from `main` |
| staging | Release candidate, E2E, load and pen tests | Synthetic + anonymised (never real personal data) | SES production (or a verified test inbox list), Razorpay test, Rekognition real | Mirrors prod topology at smaller scale |
| prod | Real users | Real | All live | Separate AWS account (recommended), restricted access |

### 2.2 CI/CD (TARGET, GitHub Actions)

```mermaid
flowchart LR
  PR["Pull request"] --> CI["CI: install (npm ci) → lint → typecheck → unit/component tests → API integration tests (Testcontainers) → build → npm audit / Dependabot → secret scan → OpenAPI diff"]
  CI --> M["Merge to main"]
  M --> DEV["Deploy dev<br/>(OIDC → AWS role, no static keys)"]
  DEV --> E2E["Playwright E2E on dev"]
  E2E --> STG["Tag / release → deploy staging<br/>DB migrations (prisma migrate deploy) as a gated step"]
  STG --> GATE["Manual approval + smoke + load test"]
  GATE --> PROD["Deploy prod (rolling / blue-green on ECS)"]
```

Requirements:
- Pin actions by commit SHA.
- Use environment-scoped secrets (or better, OIDC + AWS Secrets Manager).
- Migrations must be backwards-compatible: expand → deploy → contract.
- Keep build artefacts immutable; promote the same image through environments.

### 2.3 Operations

| Area | TARGET |
|---|---|
| Scaling | API tasks scale on CPU and connection count; Socket.IO with the Redis adapter; ALB stickiness only if long-polling is kept (WebSocket-only allows round-robin, see [08](08_REALTIME_COVERAGE.md) §9) |
| Backups | RDS automated backups + PITR (retention e.g. 7–35 days); S3 versioning on media; periodic restore drills |
| Disaster recovery | Define RPO/RTO (suggestion: RPO ≤ 15 min, RTO ≤ 4 h for launch); cross-Region snapshot copy for the DR tier (decision) |
| Observability | Structured JSON logs (redacted) → CloudWatch; OTel traces (API → DB/Redis/providers); metrics (latency, errors, socket connections, queue depth, OTP send failures, webhook failures); alarms → on-call |
| Security ops | WAF rate rules; GuardDuty; CloudTrail; least-privilege IAM per service; KMS keys; Secrets rotation |
| Cost | Fargate + RDS + ElastiCache + NAT are the main fixed costs; Cognito Essentials per MAU; Rekognition per liveness check; SES per email (confirm current prices before budgeting) |

### 2.4 Frontend hosting (TARGET)

- S3 + CloudFront (OAC).
- SPA fallback to `index.html` for client routes.
- Long-cache hashed assets; no-cache `index.html`.
- CSP allowing the API, CDN, Cognito/Amplify endpoints (liveness streaming) and Razorpay Checkout.
- Environment-specific public config injected at build time (`VITE_*`) or served from a small `/config.json` (lets one build be promoted through environments; recommended).
