# Phase 4 — Authentication

Students sign in with a **one-time code emailed to their college address** or with **Google**. The server owns identity end to end:

- The API issues and checks codes, and verifies Google ID tokens.
- The API creates accounts and runs sessions.
- The browser holds only an `HttpOnly` cookie it cannot read. Every screen learns who is signed in from `GET /v1/auth/session`.

| Document | Contents |
|---|---|
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Design, data flow, the Cognito evaluation and the decision, frontend integration |
| [API.md](API.md) | Endpoints, request and response shapes, error codes |
| [SECURITY.md](SECURITY.md) | Threat model and controls, findings fixed in this phase, accepted risks |
| [TESTING.md](TESTING.md) | Backend, frontend and browser (E2E) suites, and how to run them |
| [MANUAL_SETUP.md](MANUAL_SETUP.md) | SES, the Google OAuth client, secrets and proxy trust (MW-010 to MW-016) |
| [MOCK_AUDIT.md](MOCK_AUDIT.md) | What was removed, and what is left for later phases |
| [DONE.md](DONE.md) | Gate evidence and the 16 conditions |

## Run it locally

```powershell
cd backend
docker compose up -d                              # PostgreSQL, Valkey, Mailpit, RustFS
.venv\Scripts\alembic upgrade head
.venv\Scripts\uvicorn app.main:create_app --factory --reload
cd ..\frontend
npm run dev                                       # http://localhost:5173 (proxies /v1 to :8000)
```

Join with any `@mitsgwl.ac.in` address. The code arrives in **Mailpit at <http://localhost:8025>**; no real email is sent locally. Google sign-in stays hidden until `GOOGLE_CLIENT_ID` is set (MW-013).
