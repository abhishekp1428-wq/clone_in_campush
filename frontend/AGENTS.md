# AGENTS.md

## Project context

Campus Crush is a phone-only social and dating app (always both, never "just a
dating app"): React + TypeScript, backed by the FastAPI
backend in `../backend`. The server owns sign-in, college and human
verification, the profile and onboarding, photos, Discover, likes, the like
quota, plans, matches, the Duo's conversation, activities and rooms and the
Campus feed; the app shows what the server says. Duo
music and films are a fictional demo catalogue made on the device.
Nothing may act or answer for the other person in a Duo. Read [ARCHITECTURE.md](./ARCHITECTURE.md)
before making structural changes, `../docs/03-engineering/build-phases/` for the backend,
[PRODUCT.md](./PRODUCT.md) for what it is and who it's for, and
[DESIGN.md](./DESIGN.md) before any visual change.

## Commands

- `npm install` then `npm run dev`. The dev server proxies `/v1` to the API,
  which must be running (see `../backend/README.md`).
- `npm run lint`, `npm run build` (type-checks, then builds) and `npm run test`
  (Vitest) must pass before finishing a change. `npm run test:e2e` runs the
  Playwright specs against the real stack (it starts its own API).
- After changing `tailwind.config.ts`, stop `npm run dev` and start it again. Tailwind caches the config in the process, so a running server compiles a new colour to nothing: no error, just elements that silently lose their background. Vite's own restart doesn't clear it.
- After a backend API change: export the OpenAPI document in `../backend`
  (`scripts/export_openapi.py`), then `npm run api:types`.

## Conventions

- **The app only runs installed on a phone** (`canRunApp()` in `lib/platform.ts`):
  the native iOS or Android app, or the web app added to a home screen. In any
  browser, on any device, `/` is the website, `/help`, `/privacy`, `/terms`, `/refunds`,
  `/guidelines` and `/contact` are public web pages, and every other path
  redirects to the install sheet. There is no login or
  sign-up on the website, so don't add links to them in `src/landing`. Only `/admin`
  stays on the web. The phone frame on a wide screen is for developers on
  `npm run dev` (`import.meta.env.DEV`) and never ships. To see what a visitor sees,
  use `npm run build` and `vite preview`. This gate decides what the interface offers;
  it isn't a security boundary, because the API can't tell a home-screen web app from
  a browser tab.
- Keep the app mobile-only: no desktop layouts and no `sm:`/`md:`/`lg:` variants.
  The exception is `src/landing/`, which is responsive (phones first).
- On the landing page, show only what's true: no stats, testimonials, partner
  logos or AI-matching claims, and no links to pages that don't exist. Fictional
  people may show how the product works, but only as labelled cut-paper drawings
  (`PaperPortrait`, `SampleTag`), never as photos or testimonials, and never in
  the app, which has real students or nobody. Keep anything that loops paused while
  off screen.
- A sheet never crosses live text on the landing page: words scroll with the page
  and only pictures pin (see DESIGN.md, "Motion").
- Keep the landing page light for a phone on mobile data (ARCHITECTURE.md, "The
  landing page"): never import the app's screens into `src/landing` (the app is
  a separate chunk), and wrap new sections after the hero in `Later` with their
  measured heights.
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
- The bottom nav is Campus · Discover · Matches · Chats · Profile only,
  and the app opens on Campus. Don't add tabs or people directories; Discover is the only way to find
  people, Duo is entered from a match, and people who like you live at the top
  of Matches. Chats lists every conversation and opens straight into one;
  Matches keeps the people who haven't spoken yet. Campus is a feed of today's posts, not a directory: nothing there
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
- Branch and year are never shown to another student and never sent to their
  browser: the server uses them to order Discover and for filters, and stops there.
  Don't add them to `PublicProfileResponse`, to signals, or to a Duo.
- Store intents and red flags as their ids (`IntentId`, `RedFlagId`), never as
  the words on screen; words live in `config/onboarding.ts`. Red flags are
  private: never render them anywhere but their owner's own onboarding step.
- Discover's order and reasons are the server's: the app words its
  `{kind, values}` signals (`lib/sharedContext.ts`) and never computes a
  ranking. Set me up's pick is the server's too (`discoveryService.pickState`
  and `makePick`): one pick per period, stored, so asking again shows the same
  person. Never call it AI, never show a score for it, and never choose or
  re-roll a pick in the app. Duo rules are pure functions in `src/state/duo/` and
  `src/state/social.ts`; derived Duo views belong in `src/lib/` (`duo`,
  `duoRecommendations`, `activities`, `games/`). Never show a compatibility score,
  relationship level, streak or ranking, and never nag: recommendations always
  give a plain, human reason.
- New Duo rooms and activities plug into the framework described in
  ARCHITECTURE.md ("Duos: rooms, activities and moments"). Record a shared
  moment only for something the two of them actually did together.
- **Games played, never a record.** A game shows how many times the two of them
  have played it and the last result, and nothing more: no win/loss record, tally,
  streak or ranking that outlives one game. Both come from the server's `games` on
  the Duo (`duo.games[kind]`, worded by `lib/games/results.ts`); never count runs
  on the device, which only loads the latest ones. An ended game (End game, or
  two weeks quiet) doesn't count and keeps no moment.
- **Games are decided by the server.** It deals the questions, words, letters and
  pages, checks every move and whose turn it is, and settles the result; the app
  shows what it says and never decides a move for either person. Moves go through
  `useRun` (and `useTurnMove` for the turn games) into `activityService`, and
  the other person's arrive as `activity:*` events. Swim Team's lockstep runs over
  the live connection (`game:ready`, `game:input`, `game:leave`; `game:start`,
  `game:input`, `game:ended`) through `realtime` in `src/services`. As everywhere,
  no `fetch` in a component or hook.
- **Where game code lives.** Pure rules and predictions in `src/lib/games/` (a
  module for each game with rules of its own, with its tests; the server's in
  `backend/app/modules/activities/rules/` are the authority). Boards in
  `components/duo/games/boards/`, drawings in `components/duo/games/marks/`.
  Every game opens on its `GameCover`; a new game plays on `GameShell` (This or
  That, Would You Rather, Guess Me, Two Truths and Campus Bingo still use
  `ActivityShell`) and uses `TurnLine`, `GameFinish` and `Problem` from
  `components/duo/activities/gameParts.tsx` rather than its own versions.
- **After dark needs both.** Its games appear only while both members have
  switched it on (`afterDarkOn` in `lib/duo.ts`); either can switch it off, and
  while either has, every After dark game, answer and moment is hidden from both.
  Never suggest it, badge it or nudge the other person: their switch is a quiet
  line in Duo settings. Its cards are server-only
  (`backend/app/modules/activities/private_content.json`, with the Petals and
  Rough Sketch words, which would give answers away), never in the shared content
  package or the app bundle; the app sees one only inside a run, when the rules
  allow. The public site may say the shelf exists and its rule, but never names
  its games.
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
- Keep text readable (WCAG AA): small pink text is `text-primary-ink`, marigold text
  `text-gold-ink`, and words on a rani or marigold fill are `text-ink`, never white.
  Colours have jobs (DESIGN.md): rani is you, marigold is shared and kept, mor is
  live. `lib/palette.test.ts` fails the build below AA; add new pairings to it.
  Use solid paper rather than tints, gradients or glows.
- Never disable zoom in the viewport; keep text fields at 16px or more, and tap
  targets at 44px where the layout allows (24px minimum).
- Logins are passwordless: an email address and a one-time code the server
  emails, or Google where the campus manages the account, through `authService`;
  the session is the server's HttpOnly cookie. Don't add passwords.
- **Campus Crush is open to one campus at a time, and the server decides which.**
  Only an address on a registered campus domain can ask for a code, and the
  refusal names the domain to use. Never write the phrase "college email" on a
  screen, never hard-code a domain into copy (`COLLEGE_EMAIL_DOMAIN` in
  `config/campus.ts`), and never word a refusal the server already worded —
  show what it said.
- Don't leave dead ends: a row with a chevron must open something, and a link
  must go somewhere real. Reading pages use `DocumentPage` and describe only
  what the app does; change them when what the server keeps changes.
- Follow "Keeping it smooth" in ARCHITECTURE.md: transform/opacity only, no CSS
  `transition` or CSS entrance animation on framer-transformed elements (wrap
  them in `Rise`), no `backdrop-filter` or big `blur()` over moving content, no
  framer `drag`/`layout` on re-rendering elements.
- Reuse the motion vocabulary (`TearStub`, `SelectionFill`, `Rise`,
  `RevealText`, `Aurora`, `animate-stamp`) rather than inventing one-off animations,
  and spend delight only on rare moments (DESIGN.md, "Motion").
- Never commit secrets; `.env*` files are gitignored.
