# Production Backend: Phases 17 to 20 Overview & Execution Guide

This document summarizes the deliverables for **Phases 17 through 20** of Campus Crush and provides step-by-step instructions for running the application, database migrations, tests, and administrative tasks.

---

## Deliverables Summary

| Phase | Title | Modules | Database Entities | Key Decisions |
|---|---|---|---|---|
| **Phase 17** | **Confessions** | `app.modules.confessions` | `confessions`, `confession_loves` | **D7**: Strict anonymity; **D8**: 3-report auto-hide. |
| **Phase 18** | **Notifications & Settings** | `app.modules.notifications`, `app.modules.users.settings` | `notifications`, modified `user_settings` | **D3**: Incognito filter in Discover; **D9**: No dating content in email. |
| **Phase 19** | **Payments (Razorpay)** | `app.modules.payments` | `payment_orders`, `payment_webhook_events` | **D10**: ₹29/week & ₹99/month pricing; HMAC SHA-256 verification. |
| **Phase 20** | **Admin & Moderation** | `app.modules.admin` | `admin_users`, `admin_sessions` | **D11**: Standalone admin accounts; least-privilege roles; audit logs. |

---

## Quickstart & Execution Guide

### 1. Environment & Dependencies

Activate the Python virtual environment and ensure dependencies are installed:
```powershell
# Using uv (installed at C:\Users\asus\.local\bin\uv.exe)
uv sync

# Or using the local virtual environment directly
.venv\Scripts\activate
```

Ensure `backend/.env` is populated with credentials (refer to `backend/.env.example`).

### 2. Database Migrations

Apply Alembic migrations up to head (including `f7c1d3e8a2b5` for Phases 17–20):
```powershell
.venv\Scripts\alembic upgrade head
```

To inspect migration status:
```powershell
.venv\Scripts\alembic current
```

### 3. Running the Server

Start the FastAPI application with Uvicorn using the factory flag:
```powershell
.venv\Scripts\python -m uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000 --reload
```
- Interactive Swagger UI: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/healthz`
- OpenAPI schema: `http://127.0.0.1:8000/openapi.json`

### 4. Running the Background Workers

To run embedded media moderation and outbox event dispatching in development, ensure `MEDIA_WORKER=embedded` and `OUTBOX_WORKER=embedded` in `.env`.
To run standalone workers:
```powershell
.venv\Scripts\python -m app.worker
```

### 5. Managing Admin Accounts (CLI)

Use the CLI to provision administrative users:
```powershell
# Create an administrator
.venv\Scripts\python -m app.cli admin create --email admin@campuscrush.test --role admin

# Create a moderator
.venv\Scripts\python -m app.cli admin create --email mod@campuscrush.test --role moderator

# List active admin accounts
.venv\Scripts\python -m app.cli admin list

# Revoke an admin account
.venv\Scripts\python -m app.cli admin revoke --email mod@campuscrush.test
```

### 6. Exporting OpenAPI Specification

Generate the updated `openapi/openapi.json` for frontend type generation (`npm run api:types`):
```powershell
.venv\Scripts\python scripts/export_openapi.py
```

### 7. Running Tests & Linters

Run the test suites covering Phases 17–20:
```powershell
# Run unit tests across all four phases
.venv\Scripts\python -m pytest tests/confessions tests/notifications tests/payments tests/admin

# Code quality and linting checks
.venv\Scripts\ruff check app tests migrations

# Static type checking
.venv\Scripts\mypy app
```

---

## Detailed Phase Documentation Links

- [Phase 17: Confessions Wall](file:///docs/production/phase-17/README.md)
- [Phase 18: In-App Notifications & Settings](file:///docs/production/phase-18/README.md)
- [Phase 19: Payments & Razorpay Integration](file:///docs/production/phase-19/README.md)
- [Phase 20: Admin & Moderation Console](file:///docs/production/phase-20/README.md)
