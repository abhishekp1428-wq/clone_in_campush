# AGENTS.md

## Project context

Campus Crush is a mobile-only, frontend-only React + TypeScript prototype. There
is no backend: screens use service interfaces backed by local mocks, and state
persists to `localStorage`. Read [ARCHITECTURE.md](./ARCHITECTURE.md) before
making structural changes.

## Commands

- `npm install` then `npm run dev` to run locally (no env vars or accounts needed).
- `npm run lint` and `npm run build` (type-checks, then builds) must pass before
  finishing a change.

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
- Use `ROUTES`, `duoPath()`, `duoChatPath()`, `duoRoomPath()`,
  `duoActivityPath()`, `duoMomentsPath()` from `src/app/routes.ts` for navigation.
- The bottom nav is Discover · Matches · Confessions · Profile only. Don't add
  tabs or people directories; Discover is the only way to find people, Duo is
  entered from a match, and people who like you live at the top of Matches.
- Discover never scrolls: the card takes whatever height is left, and short
  screens drop secondary lines (`.card-extra`) instead.
- Confessions show a username, never a name, and a handle never links to a
  profile. Keep the composer's guard against @handles and contact details.
- Store intents and red flags as their ids (`IntentId`, `RedFlagId`), never as
  the words on screen; words live in `config/onboarding.ts`. Red flags are
  private: never render them anywhere but their owner's own onboarding step.
- Discovery and Duo rules are pure functions in `src/state/social.ts` and
  `src/state/duo/`; derived views belong in `src/lib/` (`sharedContext`,
  `discovery`, `duo`, `duoRecommendations`, `activities`). Never show a
  compatibility score, relationship level, streak or ranking, and never nag:
  recommendations always give a plain, human reason.
- New Duo rooms and activities plug into the framework described in
  ARCHITECTURE.md ("Duos: rooms, activities and moments"). Record a shared
  moment only for something the two of them actually did together.
- A Duo is private to its two people. Nothing in it — conversations, moments,
  activity results, songs, films — is shown anywhere outside that Duo.
- Media is local and demo-only: tracks are synthesised (`SynthPlayer`),
  screenings are drawn on a canvas, and the UI says so (`sourceLabel`). Never
  stream, embed or scrape a real provider, and never start sound without a tap.
- Read and write browser storage only through `src/services/storage.ts`, and
  validate anything read back (see `src/lib/parse.ts`).
- Render photos with `Photo` or `SafeImage` (or `useImageFallback`, which also
  resolves uploaded `local-photo:` references). Keep uploads in `photoStore`;
  never put image data into the app state.
- Choice questions (onboarding, Edit profile) end with `AddOwn`; list the
  student's own answers with `useCustomOptions`.
- Onboarding questions are configuration (`config/onboarding.ts` `STEPS`) and
  their rules are branches of `isStepComplete`; see ARCHITECTURE.md
  ("Onboarding"). Username shape rules live in `lib/username.ts`, and whether a
  handle is free is always asked of `usernameService`.
- Every animation must respect `useReducedMotion()`.
- Keep text readable (WCAG AA): small coral text is `text-primary-ink`, gold text
  `text-gold-ink`, white words on a coral fill need `bg-primary-strong` or
  `gradient-rose-deep`. Brand coral itself is for fills, icons and big type.
- Never disable zoom in the viewport; keep text fields at 16px or more, and tap
  targets at 44px where the layout allows (24px minimum).
- Logins are passwordless (college email + one-time code) through
  `authService`; Log out keeps everything with the account. Don't add passwords.
- Don't leave dead ends: a row with a chevron must open something, and a link
  must go somewhere real. Reading pages use `DocumentPage` and describe only
  what the app does.
- A bundled student's face photo must plausibly be them and be used by nobody
  else (see `data/profiles.ts`).
- Follow "Keeping it smooth" in ARCHITECTURE.md: transform/opacity only, no CSS
  `transition` or CSS entrance animation on framer-transformed elements (wrap
  them in `Rise`), no `backdrop-filter` or big `blur()` over moving content, no
  framer `drag`/`layout` on re-rendering elements.
- Reuse the motion vocabulary (`SelectionFill`, `Rise`, `RevealText`, `Aurora`)
  rather than inventing one-off animations.
- Never commit secrets; `.env*` files are gitignored.
