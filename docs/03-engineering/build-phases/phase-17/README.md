# Phase 17: Campus Confessions Wall

**Status: COMPLETE** — re-verified 2026-10-17.
Roadmap Phase 17; Prompt "Phase 17 Confessions" (`CF1`–`CF4`, Decision D7, Decision D8).

> This page described the backend, which was sound. The 2026-10-17 verification
> found that reporting a confession was impossible at the database level and
> that the app never called the API at all. Both are fixed; see
> [DONE.md](DONE.md) for the corrected gate assessment.

Details: [IMPLEMENTATION.md](IMPLEMENTATION.md), [API.md](API.md), [TESTING.md](TESTING.md), [SECURITY.md](SECURITY.md), [MANUAL_SETUP.md](MANUAL_SETUP.md), [DONE.md](DONE.md).

## Goal
A safe, anonymous campus confessions wall scoped to the student's verified college. Identity is strictly anonymous to students; no author id, name, handle, or contact details are ever serialized in client responses.

---

## Key Features & Product Decisions

1. **Strict Author Anonymity (Decision D7)**:
   - Students see an anonymous alias (e.g. `"Campus Secret"`) and a relative timestamp.
   - The server stores `author_id` in `confessions` solely for ownership (`is_mine` computed flag, author deletion, moderation).
   - Responses NEVER expose `author_id` or identifiable user data.

2. **Server-Side Content Filtering**:
   - Length: 10–280 characters after whitespace normalization and control character stripping.
   - Identifying content detection: Regex filters automatically reject `@handles`, phone numbers (10-digit formats with spaces/hyphens), and email addresses with 422 `unprocessable`.

3. **College Scoping & Feeds (CF1)**:
   - Scoped strictly to the viewer's `college_id`.
   - Sort modes:
     - `recent`: Order by `created_at DESC`.
     - `popular`: Order by `loves_count DESC, created_at DESC`.
     - `mine`: Confessions authored by the caller.

4. **Loves & Deletion (CF2, CF3)**:
   - `POST /v1/confessions/{id}/love`: Atomic, idempotent toggle recorded in `confession_loves`. Updates `loves_count` transactionally.
   - `DELETE /v1/confessions/{id}`: Soft or hard deletion restricted to the original author (or moderation).

5. **Moderation & Auto-Hide (CF4, Decision D8)**:
   - `POST /v1/confessions/{id}/report`: Creates a moderation report with `ReportSubject.CONFESSION` and reasons (including `ReportReason.NAMES_SOMEONE`).
   - Automatically sets `hidden_at = NOW()` when distinct reports reach 3 (D8 auto-hide threshold). Hidden confessions are immediately excluded from student feeds.

---

## Database Schema (Migration `f7c1d3e8a2b5`)

### `confessions` Table
- `id`: UUID (Primary Key)
- `college_id`: UUID (FK `colleges.id`, ON DELETE CASCADE)
- `author_id`: UUID (FK `users.id`, ON DELETE CASCADE)
- `text`: VARCHAR(280) (Check: length >= 10 AND length <= 280)
- `loves_count`: INTEGER (Default 0, Check: >= 0)
- `report_count`: INTEGER (Default 0, Check: >= 0)
- `hidden_at`: TIMESTAMPTZ (Nullable, set upon >= 3 reports or admin moderation)
- `created_at`, `updated_at`: TIMESTAMPTZ
- **Indexes**:
  - `ix_confessions_college_id_created_at`: `(college_id, created_at)`
  - `ix_confessions_college_id_loves_count`: `(college_id, loves_count, created_at)`
  - `ix_confessions_author_id_created_at`: `(author_id, created_at)`

### `confession_loves` Table
- `confession_id`: UUID (FK `confessions.id`, ON DELETE CASCADE)
- `user_id`: UUID (FK `users.id`, ON DELETE CASCADE)
- `created_at`: TIMESTAMPTZ
- **Primary Key**: `(confession_id, user_id)`

---

## API Endpoints

| Method | Path | Summary | Auth | Response |
|---|---|---|---|---|
| `GET` | `/v1/confessions` | Feed list (`sort=recent\|popular\|mine`, `cursor`, `limit`) | Verified Student | 200 `{items: ConfessionOut[], next_cursor}` |
| `POST` | `/v1/confessions` | Create a confession (10–280 chars, contact filters) | Verified Student | 201 `ConfessionOut` |
| `POST` | `/v1/confessions/{id}/love` | Toggle love (idempotent like/unlike) | Verified Student | 200 `{confession_id, loved, loves_count}` |
| `DELETE` | `/v1/confessions/{id}` | Delete own confession | Verified Student (Author) | 204 No Content |
| `POST` | `/v1/confessions/{id}/report` | Report confession (auto-hides on 3rd report) | Verified Student | 200 `{reported: true, hidden: bool}` |

---

## Testing

- Unit tests in `backend/tests/confessions/test_confessions_rules.py`:
  - Enforces whitespace normalization and control character stripping.
  - Verifies minimum (10) and maximum (280) character limits.
  - Validates rejection of social handles, phone numbers, and emails.
