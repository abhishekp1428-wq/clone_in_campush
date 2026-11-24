# Phase 6 — Human (liveness) verification

The simulated "blink twice" check is gone. A student becomes **human-verified** only when the API has asked **Amazon Rekognition Face Liveness** for the result of that student's own check and the result passed.

```text
verified college member
  → POST /v1/verification/liveness/sessions      (API: CreateFaceLivenessSession + scoped STS credentials)
  → AWS FaceLivenessDetector in the browser        (video streams straight to Rekognition)
  → POST /v1/verification/liveness/sessions/{id}/result
                                                   (API: GetFaceLivenessSessionResults → threshold → record)
  → users.human_verified_at
```

`college_verified` and `human_verified` are separate facts. Neither comes from a photo upload.

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Provider evaluation and decision, backend, frontend, local development |
| [API.md](API.md) | Endpoints and error codes |
| [SECURITY.md](SECURITY.md) | Replay, reuse, forgery, cross-user protection; biometric data handling |
| [TESTING.md](TESTING.md) | Tests, and the E2E milestone (auth → college → liveness) |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | IAM roles, region, CSP, legal review (MW-016, MW-018 to MW-020) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | `MockLivenessService` removed; the local stand-in and its limits |
| [DONE.md](DONE.md) | Gate evidence |
