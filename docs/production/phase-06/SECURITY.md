# Phase 6 security

| Threat | Control | Test |
|---|---|---|
| Forged client result ("I passed") | The result endpoint takes no result: the API asks Rekognition itself, with its own role | `test_a_forged_client_result_changes_nothing` |
| Replay or re-decision | The first decision is final and replayed as-is; the provider is asked only once | `test_a_decision_is_final_and_replays_identically` |
| Using someone else's session | Sessions are bound to their creator (`user_id` in the lookup); others get 404. Rekognition session ids are unguessable, and each is stored once (unique `provider, provider_session_id`) | `test_another_students_session_cant_be_used`, `test_unknown_sessions_are_not_found` |
| Session reuse after verification | A verified student can't start another check (409) | `test_a_verified_student_cant_start_another_check`, E2E |
| Stale sessions | Rekognition expiry, plus our own abandon window (3 + 10 minutes) → *expired* | `test_an_abandoned_check_expires`, `test_provider_failures_and_expiry` |
| Low-quality or spoof attempts | Provider confidence must reach `LIVENESS_CONFIDENCE_THRESHOLD` (≥ 50, default 80) | `test_confidence_below_the_threshold_fails_then_a_retry_can_pass` |
| Cost abuse (each check is billed) | Per-student rate limit on starts; only verified college members can start | `test_starts_are_rate_limited_per_student`, `test_a_check_needs_a_verified_college` |
| Over-privileged browser credentials | STS session policy allows only `rekognition:StartFaceLivenessSession` for 15 minutes; the role itself (MW-018) allows nothing else | `test_create_session_keeps_no_images_and_scopes_the_browser_credentials` |
| Credentials cached or logged | `Cache-Control: no-store` on all API responses; never logged (the redaction processor also masks `secret`, `token` and `credential` keys) | Phase 1 middleware and logging tests |
| The local stand-in reaching production | Config refuses `local_dev` outside `local` and `test`; so does the provider's constructor | `test_the_local_provider_is_refused_outside_local_and_test` |
| CSRF on starting or deciding | Trusted-origin check | `test_a_check_needs_the_app_origin` |

## Biometric data

| What | Where | Kept |
|---|---|---|
| Camera video | Browser → Rekognition directly (WebSocket) | Never reaches our servers; no S3 output is configured |
| Reference and audit images | Not requested (`AuditImagesLimit: 0`). If Rekognition includes a reference image in the result, it is dropped unread | Not kept |
| Confidence score, status, reason, times | `liveness_sessions` | Yes (needed to explain decisions and tune the threshold) |
| Decision events | `audit_logs` (`liveness.started`, `liveness.passed`, `liveness.not_passed`) | Yes |

The Privacy page states this. The legal review of consent wording under India's DPDP Act is MW-020.
