# Phase 3 security review

| Question | Answer |
|---|---|
| Can secrets be committed? | Templates hold placeholders only (tested); `.env*` ignored (tested); CI needs no secrets |
| Can secrets leak into logs or error messages? | `SecretStr` masking, a safe startup summary, and log redaction (tested). Validation errors name the variable, never the value |
| Can a deployed environment run with insecure settings? | No. Startup refuses non-TLS PostgreSQL/Redis, http origins and SQL echo in staging/production (tested) |
| Can a developer accidentally point local tools at production? | Local `.env` holds only local values; production credentials exist only in Secrets Manager and are never downloaded to laptops (policy, MW-007) |
| CI supply chain | Actions use major-version tags. **Follow-up:** pin to commit SHAs when the repository goes public or deploy jobs are added (recorded as MW-008 notes) |
