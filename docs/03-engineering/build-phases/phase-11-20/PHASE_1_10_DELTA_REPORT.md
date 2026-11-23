# Phase 1–10 delta report (start of Phases 11–20)

> **Status: historical.** A point-in-time report checked on 2026-09-26, at the start of Phases 11 to 20. It does not describe the app as it is now. For the current documentation, start at [docs/README.md](../../../README.md).

Checked on 2026-09-26 against `main` at `de0f982`, the last Phase 1–10 commit.

## What changed since Phase 1–10 finished

Nothing in the code. The only new file is this run's brief,
`docs/03-engineering/build-phases/phase-11-20/PHASE_11_20_PROMPT.txt`.

## What the brief got wrong

The brief says `UserStatus` "is only checked at sign-in", so an open session
isn't stopped. That's not so: `resolve_session` (`backend/app/modules/auth/sessions.py`)
refuses any session whose account isn't `active`, so a suspended student's
next request is already a 401. Phase 11 still revokes their sessions when
they're suspended, so that lifting the suspension doesn't bring back old
sessions.

## Still true

- The Duo, Duo media and Confessions are the three production mock paths left
  (Phase 1–10 mock report, section 6).
- There's no outbox table.
- Reports are profile-only, and nothing but the database shows them to anyone.
- The four tabs are Discover, Matches, Confessions, Profile.
- The Duo on the device is keyed `duo-<profileId>`. The server's match id is
  kept separately, in `AppProvider`'s `matchIds` map.

## Found while reading

- Discover already hides blocked, suspended and reported people in SQL
  (`discovery/service.py` `_visible`), and a block already ends the pair's
  match. Phase 11 moves those rules into one shared policy rather than adding
  them again.
- The Duo's settings sheet reports the partner's *profile*. Phase 11 makes it
  a report about the *Duo*, so the case points at the Duo whose content may
  need to be held (decision D6).
- React Router's fix is `react-router-dom` 7.18.4 (a major version). The app
  already runs with the only v7 future flag it needs (`v7_startTransition`).
