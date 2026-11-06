# AGENTS.md

## Project context

Campus Crush is a mobile-only React + TypeScript app backed by the FastAPI
backend in `../backend`. The server owns sign-in, college and human
verification, the profile and onboarding, photos, Discover, likes, the like
quota, plans, matches, the Duo's conversation, activities and rooms, the
confessions wall and the Campus feed; the app shows what the server says. Duo
music and films are a fictional demo catalogue made on the device.
Nothing may act or answer for the other person in a Duo. Read [ARCHITECTURE.md](./ARCHITECTURE.md)
before making structural changes, and `../docs/production/` for the backend.

## Commands

- `npm install` then `npm run dev`. The dev server proxies `/v1` to the API,
  which must be running (see `../backend/README.md`).
- `npm run lint`, `npm run build` (type-checks, then builds) and `npm run test`
  (Vitest) must pass before finishing a change. `npm run test:e2e` runs the
  Playwright specs against the real stack (it starts its own API).
- After a backend API change: export the OpenAPI document in `../backend`
  (`scripts/export_openapi.py`), then `npm run api:types`.

## Conventions

- Keep it mobile-only: no desktop layouts and no `sm:`/`md:`/`lg:` variants.
  Wide screens are handled by `MobileFrame` (a centred 375×667 phone card).
  The exception is `src/landing/`, the public website for signed-out visitors
  at `/`: it is responsive (phones first) and renders outside the frame.
- On the landing page, show only what's true: no stats, testimonials, partner
  logos or AI-matching claims, and no links to pages that don't exist. Build its
  demo from real app data and components (`landing/data.ts`), keep anything that
  loops paused while off screen, and use `Face` rather than `Photo` for its images.
- Keep the landing page light for a phone on mobile data (ARCHITECTURE.md, "The
  landing page"): never import the app's screens into `src/landing` (the app is
  a separate chunk), wrap new sections after the hero in `Later` with their
  measured heights, and size photos with `photoAt`.
- Fonts are self-hosted (`public/fonts`, `@font-face` in `src/index.css`); don't
  add a Google Fonts link back.
- Size screens with `h-app` / `min-h-app` / `max-h-app*` utilities, never
  `dvh`/`vh`/`screen` units.
- Preserve existing UI, copy and animations unless the task is a redesign.
- Strict TypeScript: no `any`, no `@ts-ignore`; import types with `import type`.
  Domain types live in `src/types/`.
- Talk to external concerns through `src/services/` interfaces; swap
  implementations only in `src/services/index.ts`. Services never import UI.
  HTTP goes through `src/services/api` (typed by `schema.gen.ts`, generated from
  the backend's OpenAPI): never call `fetch` from components or hooks.
- **The server decides.** Identity, college, verification, the profile, photos,
  who Discover shows, likes, the quota, the plan and matches come from the API.
  Never decide them on the device, never keep a local copy that could grant
  something (a count, a plan, a liked id), and never fall back to local or
  bundled data when a request fails: show the loading, empty or error state.
- A write that could be retried (a like, an unmatch) sends an idempotency key:
  one per user action, reused by that action's retries.
- Use `ROUTES`, `duoPath()`, `duoChatPath()`, `duoRoomPath()`,
  `duoActivityPath()`, `duoMomentsPath()`, `campusGamePath()` from
  `src/app/routes.ts` for navigation.
- The bottom nav is Campus · Discover · Matches · Confessions · Profile only,
  and the app opens on Campus. Don't add tabs or people directories; Discover is the only way to find
  people, Duo is entered from a match, and people who like you live at the top
  of Matches. Campus is a feed of today's posts, not a directory: nothing there
  becomes a like, a match or a Duo.
- Campus photos all show at `POST_RATIO` (`lib/crop.ts`), in the feed and the
  composer's preview, so the cropper's frame is what gets seen. Keep double tap
  to like working alongside tap to open.
- The Campus circles are stories, not links to posts: they play the same posts,
  and which ones were watched is kept on the device, only to dim a circle.
- Campus posts last 24 hours and only their author sees the like count. A game
  played from a post needs the author's consent and is never saved — don't add
  scores, history or anything that outlives the game.
- Discover never scrolls: the card takes whatever height is left, and short
  screens drop secondary lines (`.card-extra`) instead.
- Confessions show a username, never a name, and a handle never links to a
  profile. Keep the composer's guard against @handles and contact details.
- Store intents and red flags as their ids (`IntentId`, `RedFlagId`), never as
  the words on screen; words live in `config/onboarding.ts`. Red flags are
  private: never render them anywhere but their owner's own onboarding step.
- Discover's order and reasons are the server's: the app words its
  `{kind, values}` signals (`lib/sharedContext.ts`) and never computes a
  ranking. Duo rules are pure functions in `src/state/duo/` and
  `src/state/social.ts`; derived Duo views belong in `src/lib/` (`duo`,
  `duoRecommendations`, `activities`). Never show a compatibility score,
  relationship level, streak or ranking, and never nag: recommendations always
  give a plain, human reason.
- New Duo rooms and activities plug into the framework described in
  ARCHITECTURE.md ("Duos: rooms, activities and moments"). Record a shared
  moment only for something the two of them actually did together.
- A Duo is private to its two people. Nothing in it — conversations, moments,
  activity results, songs, films — is shown anywhere outside that Duo.
- Media is local and demo-only: tracks are synthesised (`SynthPlayer`),
  screenings are drawn on a canvas, and the UI says so (`sourceLabel`). Never
  stream, embed or scrape a real provider, and never start sound without a tap.
- Read and write browser storage only through `src/services/storage.ts`, and
  validate anything read back (see `src/lib/parse.ts`). Browser storage holds
  only what is still local (settings, Duos, flags), never anything the server owns.
- Render photos with `Photo` or `SafeImage` (or `useImageFallback`). Photos are
  uploaded through `mediaService` to object storage and shown by the server's
  signed URLs; never put image data into the app state or browser storage.
- Choice questions (onboarding, Edit profile) end with `AddOwn`; list the
  student's own answers with `useCustomOptions`.
- Onboarding questions are configuration (`config/onboarding.ts` `STEPS`) and
  their rules are branches of `isStepComplete`; see ARCHITECTURE.md
  ("Onboarding"). The server checks every answer again. Username shape rules
  live in `lib/username.ts`, and whether a handle is free is always asked of
  `usernameService`.
- Every animation must respect `useReducedMotion()`.
- Keep text readable (WCAG AA): small coral text is `text-primary-ink`, gold text
  `text-gold-ink`, white words on a coral fill need `bg-primary-strong` or
  `gradient-rose-deep`. Brand coral itself is for fills, icons and big type.
- Never disable zoom in the viewport; keep text fields at 16px or more, and tap
  targets at 44px where the layout allows (24px minimum).
- Logins are passwordless (college email + a one-time code the server emails,
  or Google for Workspace campuses) through `authService`; the session is the
  server's HttpOnly cookie. Don't add passwords.
- Don't leave dead ends: a row with a chevron must open something, and a link
  must go somewhere real. Reading pages use `DocumentPage` and describe only
  what the app does; change them when what the server keeps changes.
- Bundled students (`data/profiles.ts`) only illustrate the landing and welcome
  screens. Never show them in the app as if they were real students. Each one's
  face photo must plausibly be them and be used by nobody else.
- Follow "Keeping it smooth" in ARCHITECTURE.md: transform/opacity only, no CSS
  `transition` or CSS entrance animation on framer-transformed elements (wrap
  them in `Rise`), no `backdrop-filter` or big `blur()` over moving content, no
  framer `drag`/`layout` on re-rendering elements.
- Reuse the motion vocabulary (`SelectionFill`, `Rise`, `RevealText`, `Aurora`)
  rather than inventing one-off animations.
- Never commit secrets; `.env*` files are gitignored.
