# Phase 7 manual setup

**MW-021: `FIELD_ENCRYPTION_KEYS`.** Generate one secret per environment:

```text
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Store it as `campus-crush/<env>/FIELD_ENCRYPTION_KEYS` with the value `k1:<secret>` in Secrets Manager, and reference it from the task definition's `secrets`.

The API refuses to start in staging and production with a short or placeholder key.

**Never lose this key.** Encrypted red flags and in-progress onboarding can't be read without it. Keep Secrets Manager's deletion recovery window at its maximum.

Rotation procedure: [SECURITY.md](SECURITY.md).
