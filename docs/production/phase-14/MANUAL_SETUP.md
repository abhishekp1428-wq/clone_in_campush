# Phase 14: Manual setup

1. **Apply the migration**: `alembic upgrade head`. It adds `activity_runs`,
   `activity_answers` and `duo_moments`.
2. **The encryption key covers activity answers now.** Answers are encrypted
   with the keys in `FIELD_ENCRYPTION_KEYS` (MW-021), like messages and private
   red flags. Rotate by adding the new key first and keeping the old ones;
   losing a key makes that key's answers unreadable.
3. **Changing activity content** (a question, a bingo square, a limit):
   - edit `frontend/src/data/duoActivities.json`;
   - copy it over `backend/app/modules/activities/content.json`;
   - deploy both. `tests/activities/test_content.py` fails until the two match.
   - Retire a question by removing it: runs that already used it keep its id,
     and the app shows "No questions left right now" only if it can't find the
     words for an open run's question. So remove a question only when no run
     is open on it, or keep its words until those runs finish.
4. **After deploying**, students who used the earlier builds find their Duo's
   old on-device history (moments, queue and invitations from the simulated
   partner) gone once. That's intended: it was never the other student's.

No new external services or settings.

## Register

- **MW-032** (real Duos) is closed in the Phase 1–10 register. Chat (Phase 13)
  and activities (Phase 14) are real, and nothing simulates the partner. What
  stays on the device until Phase 15 (rooms and invitations) is disclosed and
  never speaks for the other student.
- No new MW items.
