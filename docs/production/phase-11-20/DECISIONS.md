# Phases 11–20: product decisions used

The brief (`PHASE_11_20_PROMPT.txt`) lists decisions D1 to D11. The owner left
every answer as DEFAULT, so each default below was taken. **Every one needs
the owner's confirmation before production.**

| # | Decision | Taken | Used in | Status |
|---|---|---|---|---|
| D1 | Intent filter (MW-033) | No change in this run; MW-033 stays open | — | Default taken, confirm before production |
| D2 | "Show me" and identities (MW-029) | Current behaviour kept | — | Default taken, confirm before production |
| D3 | Incognito | Hides you from Discover for everyone you haven't liked; people you liked still see you; matches and Duos are unaffected | Phase 18 | Default taken, confirm before production |
| D4 | Read receipts | Reciprocal: off means you neither send nor see them | Phase 13 | Default taken, confirm before production |
| D5 | Duo music and films | No licensed provider; the labelled demo catalogue stays, and everything shared is synced through the server | Phase 15 | Default taken, confirm before production |
| D6 | Duo content when a Duo ends | Deleted for both; content referenced by an open report is kept for moderators until the case closes plus a retention period set by counsel | Phases 11, 16 | Default taken, confirm before production |
| D7 | Confessions identity | Anonymous to every student; the author is kept on the server for ownership and moderation; the wall is the viewer's college | Phase 17 | Default taken, confirm before production |
| D8 | Confessions moderation | Post-moderation; hidden after 3 distinct reports until reviewed | Phase 17 | Default taken, confirm before production |
| D9 | Email | Never about likes, matches, messages or confessions; only account and security email; no web push in this run | Phase 18 | Default taken, confirm before production |
| D10 | Payment model | Razorpay Subscriptions if a weekly period is supported (else a 7-day Order); cancel at period end; no pro-rata refunds; upgrades now, downgrades at period end | Phase 19 | Default taken, confirm before production |
| D11 | Admin sign-in | Separate allow-listed admin accounts (CLI), email code plus TOTP, short idle timeout, a separate admin entry | Phase 20 | Default taken, confirm before production |

## How the decisions were applied

- **D6, suspension (Phase 11).** The brief listed suspension among the ways
  a Duo *ends*. A suspension can be lifted, so it **hides** the student's Duos
  (404 for the partner, gone from Matches) without ending them. Restoring the
  student brings the Duos back. A **ban** ends them for good. Content removal
  on ending comes in Phase 16.
- **D6, reports (Phase 11).** A report made inside a Duo is a `duo` report.
  Its case points at the Duo, whose content Phase 16 keeps while the case is
  open.
- **D5, music and films (Phase 15).** No licensed provider. Spotify's policy
  rules out streaming in a commercial app; TMDB needs a commercial agreement
  and provides no playback; YouTube's player rules allow a visible embedded
  player only (`docs/production/phase-15/PROVIDER_RESEARCH.md`). The demo
  catalogue is one package the app and the server share, and the queue,
  reactions, the film and play/pause/seek are all synced through the server.
- **Non-members get 404 (Phase 11).** Phase 0 said 403 for a Duo the student
  isn't in. The codebase answers 404 for other people's resources, which
  doesn't reveal that the Duo exists, and Phase 11 follows that.
