# Secrets policy

1. **No secret is ever committed.**
   - `.env` and `.env.*` are gitignored in `backend/` and `frontend/` (verified by `test_git_ignores_local_secret_files`); only `.env.example` templates are tracked.
   - Templates contain only empty values or local-only placeholders (`*_local_only`, `change-me`). `test_env_templates_contain_no_secrets` scans them, including for AWS, Google and Razorpay key formats and private-key blocks.
2. **Staging and production secrets live in AWS Secrets Manager.**
   - The ECS task definition references them (`secrets:` → `valueFrom` ARN); they arrive as environment variables at runtime only.
   - The API task role may read only its own environment's secrets.
3. **Secrets never reach logs.**
   - Connection strings are `SecretStr` (masked in `repr`/dumps).
   - The startup log uses `Settings.safe_summary()` (hosts only).
   - The log processor redacts sensitive keys.
   - All three are covered by tests.
4. **No AWS keys anywhere.**
   - Services use IAM roles (ECS task role).
   - CI uses GitHub OIDC to assume a deploy role (MW-008). No long-lived access keys exist.
5. **Rotation.**
   - Database passwords: Secrets Manager rotation (RDS integration).
   - Application keys introduced later (OTP pepper, field-encryption key): versioned. Rotating means adding a new version and keeping the old one readable until data encrypted with it is re-encrypted (Phase 7 documents the procedure).
6. **Frontend variables are public by definition** (`VITE_*` ships in the bundle). Never put a secret there.

Secrets inventory (grows by phase; values never written anywhere in the repository):

| Secret | Phase | Environments |
|---|---|---|
| `DATABASE_URL` (app role) + migrator URL | 1–2 | development, staging, production |
| `REDIS_URL` (with auth token) | 1 | development, staging, production |
| `AUTH_SECRET` | 4 | development, staging, production (a different value in each) |
| `SMTP_PASSWORD` | 4 | only if an authenticated SMTP relay is ever used instead of SES (not planned) |
| `FIELD_ENCRYPTION_KEYS` | 7 | development, staging, production (a different key in each; never deleted while data encrypted with it exists) |
| `MEDIA_SECRET_ACCESS_KEY` | 8 | **local only** (the docker compose store's key; config refuses it without a local endpoint). Deployed environments have none: the task role signs uploads and photo URLs |

Rotating `AUTH_SECRET` (Phase 4): deploy the new value. Codes sent in the last 10 minutes stop working (students request a new one), and rate-limit counters and audit IP hashes restart under the new key. Sessions are unaffected: their tokens are stored as unkeyed SHA-256 hashes.

Rotating `FIELD_ENCRYPTION_KEYS` (Phase 7): prepend the new pair and keep the old one until nothing encrypted with it remains (docs/03-engineering/build-phases/phase-07/SECURITY.md).

Not secrets, by design: `GOOGLE_CLIENT_ID` (public; Google sign-in uses ID-token verification, so there is no client secret), SES access (the ECS task role grants `ses:SendEmail`; there are no keys), and S3 and Rekognition access for photos (the task role again, MW-023). Signed photo URLs are credentials in the loose sense (anyone holding one can load that photo until it expires), so they are never logged.
