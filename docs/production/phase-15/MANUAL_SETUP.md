# Phase 15: Manual setup

1. **Apply the migration**: `alembic upgrade head`. It adds `duo_invitations`,
   `duo_queue_items`, `duo_track_reactions`, `duo_scene_reactions` and
   `duo_media_states`.
2. **Housekeeping runs where the outbox does.**
   - With `OUTBOX_WORKER=embedded` (the default), each API task runs the
     jobs; several tasks at once are safe.
   - With `OUTBOX_WORKER=external`, the worker service (`python -m
     app.worker`, MW-026/MW-037) runs them.
   - Its logs show `housekeeping_started` and, when invitations expire,
     `housekeeping_job` with `job=expire_invitations`.
   - Nothing to configure.
3. **Changing the demo catalogue** (a track, a film, the starter songs):
   - edit `frontend/src/data/demoCatalogue.json`;
   - copy it over `backend/app/modules/rooms/catalogue.json`;
   - deploy both. `tests/rooms/test_catalogue.py` fails until they match.
   - Don't remove a track or film a Duo may still have queued or chosen.
     Keep it, or migrate those rows first.
4. **After deploying**, students who used earlier builds find their Duo's
   rooms start fresh from the server (queue, film, invitations); only their
   subtitles choice stays. That's intended: the rooms were on the device until
   now.

No new external services, secrets or settings. A licensed music or film
provider is a Phase 21+ product decision (D5,
[PROVIDER_RESEARCH.md](PROVIDER_RESEARCH.md)); it needs a commercial agreement
before any integration.
