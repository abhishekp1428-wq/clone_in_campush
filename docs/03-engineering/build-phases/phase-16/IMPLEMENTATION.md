# Phase 16 implementation

## Files

### Backend

| File | Change |
|---|---|
| `app/modules/duos/moments.py` | Added `PAGE_DEFAULT`/`PAGE_MAX`, `Timeline`, `timeline()`. The module docstring now records why the timeline exists. |
| `app/modules/duos/schemas.py` | Added `SharedMomentOut`, `SharedMomentsPage`. |
| `app/modules/duos/service.py` | Added `moments_page()`. |
| `app/modules/duos/router.py` | Added `GET /{duo_id}/moments`. |

No migration. `duo_moments` already had `UniqueConstraint(match_id,
source_key)` and `ix_duo_moments_match_id_created_at`, which is exactly the
order the timeline reads in.

### Frontend

| File | Change |
|---|---|
| `services/duos/DuoService.ts` | Added `ServerMoment`, `MomentsPage`, `moments()`. |
| `services/duos/HttpDuoService.ts` | Implemented `moments()`. |
| `state/duo/moments.ts` | **New.** `withServerMoments`: words each moment and merges it in. |
| `state/social.ts` | Added `withSharedMoments`. |
| `state/AppProvider.tsx` | `loadActivities` now loads the history after the runs. |
| `lib/parseDuo.ts` | Stops reading moments from the device; the moment parsers are deleted. |
| `pages/duo/DuoLayout.tsx` | Tracks `contentLoading` and puts it on the Duo context. |
| `components/duo/duoContext.ts` | Added `contentLoading`. |
| `pages/duo/DuoHome.tsx` | Skeletons wait on `contentLoading`. |
| `hooks/useSimulatedLoad.ts` | **Deleted.** |

## Why the words stay in the app

A moment's text is built by `momentText(duo, run, partnerName)` from the run's
own answers, and for the rooms from the catalogue entry (`songLovedMoment`,
the film's `moment.label`). Three reasons it stays there:

1. **Privacy.** Wording `two_truths` or `guess_me` on the server means echoing
   what each student wrote. The app already holds the run it is entitled to
   see; the server would have to decide per kind what is safe to repeat.
2. **It is presentation.** The phrasing changes with the UI. Storing it would
   freeze one wording into the database and leave old rows reading differently
   from new ones.
3. **It would duplicate the catalogue.** The track and film titles live in the
   shared catalogue package both sides already have.

So the DTO is identity plus provenance: `id`, `kind`, `sourceKey`, `runId`,
`createdAt`.

## Ordering and paging

`ORDER BY created_at DESC, id DESC`, `LIMIT limit + 1`. The extra row decides
`has_more` without a second count query.

The cursor is the **pair** `(created_at, id)`, compared as a row value:

```sql
WHERE (created_at, id) < (:before, :before_id)
```

Ordering by `id` as a tie-break is not enough on its own — the *cursor* has to
carry it too. A first attempt here returned only `nextBefore`, and with four
moments sharing one timestamp and a page size of two it returned two of them
and then nothing: `created_at < before` excludes every row with that same
timestamp, including the ones not yet shown. `test_moments_in_the_same_instant_are_not_skipped`
creates four moments with an identical `created_at`, pages through with
`limit=2`, and asserts all four arrive exactly once.

`before_id` is optional, so a client sending only `before` still pages
correctly, just without the tie-break.

## Merge rules in the app

`withServerMoments(duo, moments, partnerName)`:

1. Sorts the server's page oldest first.
2. Words each one; **skips** any it cannot word (an unknown catalogue id, or an
   activity whose run has not loaded). An older client meeting a newer
   `MomentKind` therefore shows fewer cards rather than empty ones.
3. Drops anything this session had for a source the server also knows, so the
   server's copy wins.
4. Returns the same `Duo` object when nothing changed, so React does not
   re-render the wall on every reconnect.

The history loads **after** the runs in `loadActivities`, because step 2 needs
them. Loading it first would silently drop every activity moment.

## Known limitation

The wall is read when the Duo opens and after a reconnect, not pushed. If one
student finishes an activity while the other is looking at the wall, the second
sees it on their next open. The realtime event for a finished run already
arrives and updates the Duo, so the activity itself is live — only the wall's
own list is not. No UI promises otherwise.
