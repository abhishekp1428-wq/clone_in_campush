# Architecture

Campus Crush is a **mobile-only**, **frontend-only** React + TypeScript prototype.
There is no backend: screens talk to service interfaces whose current
implementations are local mocks, and app state persists to `localStorage`.
The one exception to mobile-only is the public landing page (`src/landing/`),
a responsive website shown to signed-out visitors at `/`.

Stack: React 18, TypeScript (strict), Vite 8, React Router 6, Tailwind CSS 3,
framer-motion 11, lucide-react icons, Radix Toast.

## How the app starts

```
index.html → src/main.tsx → app/App.tsx
  <AppProvider>            state/AppProvider.tsx — global state + persistence
    <BrowserRouter>
      <Surface>            `/` before onboarding → <LandingPage/> (lazy chunk, no frame)
        <MobileFrame>      everything else: components/layout/MobileFrame.tsx — phone-width shell
          <AppScreens/>    app/AppScreens.tsx (lazy chunk):
            <ScrollToTop/>   resets scroll on each pushed route
            <AppRoutes/>     route table (below)
            <Toaster/>       toast notifications
```

`Surface` (in `app/App.tsx`) picks between the two: a visitor who hasn't
finished onboarding and is at `/` gets the landing page; anything else gets the
app. Both are chunks of their own: people using the app never download the
landing page, and a visitor on the landing page doesn't download the app before
they need it. The phone frame draws at once and the screens arrive inside it.
Once the landing page has loaded and settled it fetches the app in the
background (`usePreloadApp`: skipped on data saver or 2G, and done at once if a
finger touches Join or Log in), so the tap into the app is instant.

Libraries only the app uses (Radix toasts, canvas-confetti) are split into an
`app-vendor` chunk in `vite.config.ts`, so they stay off the landing page too.

## Mobile-only shell

The product is designed for 360–430 px phones only. `MobileFrame` (styles in
`src/index.css`, `.mobile-frame`) keeps it that way everywhere:

- **Phones (≤ 430 px):** the frame is just the page; the window scrolls.
- **Wider screens:** the same mobile UI renders as a 375×667 phone screen
  centred on the page (it shrinks to fit shorter windows). The card has a
  `transform`, which makes it the containing block for `position: fixed` UI
  (bottom nav, sheets, modals, toasts), and an inner scroller (`#app-scroll`)
  handles page scrolling.

Screen heights come from the `--app-h` variable: `100dvh` on phones, the card's
height on wider screens. Size screens with the `h-app`, `min-h-app`,
`max-h-app` and `*-app-<percent>` utilities (defined in `src/index.css`), never
with `dvh`/`vh`/`screen` units, or they will overflow the card on desktop.
`min-h-app-tab` is one screen minus the space `AppShell` reserves for the
floating nav; Discover uses it so its action buttons always sit above the nav,
with the swipe card taking the height that's left. On short screens the card
shows less text (a CSS container query on `.swipe-deck` does this).

There are no desktop breakpoints: don't add `sm:`/`md:`/`lg:` variants to app
code (the landing page in `src/landing/` is the one place they belong). Screen edges use safe-area insets (`env(safe-area-inset-*)`, usually via
`max(<padding>, env(...))`) so notches and home indicators are respected.

The viewport meta sets `interactive-widget=resizes-content`: on Android the
layout (and `100dvh`) shrinks above the on-screen keyboard, keeping bottom
actions such as Continue and the chat input visible. iOS ignores it and scrolls
the focused field into view instead.

## Product model: Discover → Match → Duo

After onboarding the app has four tabs, and nothing else in the bottom nav:

- **Discover** — people you haven't connected with yet. One card at a time,
  ordered by shared context, with Pass · Undo · Like · View. The only way to
  find people: there is no directory or search. The screen never scrolls; the
  card takes the height that's left.
- **Matches** — at the top, **people who like you** (like one back from their
  profile and it's a match at once); then the people you've mutually liked,
  sorted into New matches, Active Duos, Conversations and (collapsed) Past
  matches.
- **Confessions** — the campus wall. Everyone posts under their **username,
  never their name**; posts can be loved, reported, or deleted by their author.
  A handle doesn't link to a profile, so it's as far as it goes.
- **Profile** — you: profile, edit, preferences, likes & plan, settings.

A **Duo** is the private space two matched students share, entered from a match
(never a tab): a home, seven rooms to do things in, a conversation and the
moments you've collected. A like on someone who already likes you creates the
match *and* its Duo. Nothing in a Duo is public — no scores, levels, streaks or
rankings, and nothing is shared outside the two of them.

## Routing

Paths live in `app/routes.ts` (`ROUTES`, `duoPath`, `duoChatPath`,
`duoRoomPath`, `duoActivityPath`, `duoMomentsPath`); never hard-code path
strings.

| Path                          | Screen                        | Access              |
| ----------------------------- | ----------------------------- | ------------------- |
| `/welcome`                    | Welcome                       | public              |
| `/signup`                     | Sign-up wizard                | public              |
| `/login`                      | Login                         | public              |
| `/onboarding`                 | Onboarding → plan choice      | public              |
| `/`                           | Landing page before onboarding; Discover after | public |
| `/discover`                   | Discover (`?view=<id>` opens a profile) | finished onboarding |
| `/matches`                    | Matches (`?view=<id>` opens a profile) | finished onboarding |
| `/confessions`                | Confessions                   | finished onboarding |
| `/duo/:duoId`                 | Duo home                      | finished onboarding |
| `/duo/:duoId/chat`            | Conversation in the Duo       | finished onboarding |
| `/duo/:duoId/room/:room`      | A Duo room                    | finished onboarding |
| `/duo/:duoId/play/:activity`  | A Duo activity                | finished onboarding |
| `/duo/:duoId/moments`         | Shared moments                | finished onboarding |
| `/profile`, `/edit-profile`, `/settings`, `/preferences`, `/plan` | Profile area | finished onboarding |
| `/help`, `/privacy`, `/guidelines` | Help & FAQs, Privacy, Community guidelines (`DocumentPage`) | public |
| `*`                           | 404                           | public              |

`RequireOnboarding` redirects to `/welcome` until onboarding is complete.
`AppShell` wraps the tabs and Profile's sub-pages with the bottom navigation;
`pages/duo/DuoLayout.tsx` wraps the Duo routes (no tab bar) and hands each Duo
screen its context. Overlays that should close on the phone's back gesture
(the profile view) live in the URL via `useOverlayParam`; deeper screens return
with `useBackNavigation` (Activity → Duo → Matches, Conversation → Duo).

## Folder structure

```
src/
  app/          App root (App.tsx: which surface to show), route table (AppScreens.tsx), route guard
  pages/        One component per route (auth/ holds login + sign-up)
  components/
    layout/     MobileFrame, AppShell (bottom nav), ScrollToTop
    brand/      Logo, Google icon
    ui/         Shared primitives: Pill/Badge/Verified, BottomSheet, Photo, AddOwn ("Add your
                own" answers), SelectionFill, EmptyState, ErrorBoundary, toasts
    motion/     Motion building blocks: RevealText (word-by-word rise), Rise (entrance
                cascade), Aurora (drifting colour backdrop)
    auth/       Auth screen shell, text field
    signup/     Sign-up steps (college email, OTP, Google, human check)
    onboarding/ Question steps, profile preview, plan screen, transitions
    discovery/  Card stack (SwipeCard + ProfileCardFace variants), action bar, likes-you
                rail (shown on Matches), profile view + gallery, filters, likes sheet,
                Match Moment, intro
    confessions/ Confession card, composer sheet, report / delete sheet
    duo/        Duo header, settings sheet; home/ holds the Duo home's parts (hero, first-Duo
                welcome, invitations, experiences, conversation preview, moments wall),
                rooms/ a screen per room (music/ and movie/ hold their players and art),
                moments/ the moment cards and detail, activities/ the activity shell, the
                3·2·1 reveal and one screen per activity
    safety/     Report and block flows
    plan/       Plan card (onboarding + Plan page)
  services/     Service interfaces + local/mock implementations (see below)
  state/        AppProvider/useApp, social.ts (pure discovery + Duo transitions), persistence
  types/        Domain types (single source of truth)
  data/         Mock profiles, activity content, simulated partner scripts
  config/       Product configuration (campus, onboarding, discovery filters, plans, activities)
  hooks/        useTimeouts, useImageFallback, useCustomOptions, useOverlayParam,
                useBackNavigation, useSimulatedLoad
  lib/          Pure helpers: shared context, discovery queue, Duo views and room
                recommendations, activity rules, media lookups, custom answers, username
                rules, intents (ids ↔ words, old answers migrated), the place line
                ("MITS Gwalior · Hostel"), confession rules, like quota, dates, parsers,
                motion presets, idle scheduling; image.ts prepares uploaded photos
  landing/      The public landing page (see "The landing page"): sections/ one file per
                beat of the page, screens/ the app screens shown inside its phone, components/
                its own primitives (PhoneFrame, Headline, CtaLink, Face…), data.ts the demo
                story it tells, tokens.ts its type scale, spacing and motion
```

Dependencies flow one way: `pages → components → state/services → data/config/lib → types`.
Services never import UI.

## State

`state/AppProvider.tsx` holds the global state and exposes it through `useApp()`:
the signed-in profile, plan and settings, and the **social state**: discovery
decisions (liked / passed / blocked ids and the last pass, for Undo), discovery
preferences, the like quota, every Duo, and a few one-time flags.

The social rules are pure functions in `state/social.ts` (`applyLike`,
`applyPass`, `applyUndo`, `applySendMessage`, `applyReveal`, `applyDue`, …):
each takes the state and an explicit `now` and returns the next state. The
provider keeps the state in a ref mirrored to React state, so an action like a
like can report synchronously whether it matched. It also owns one timer that
wakes up for the next simulated partner event (typing, a reply, an activity
answer that arrives later) and applies everything due.

Persistence (`state/persistence.ts`):

- Saved to `localStorage` on every change under `campus_crush_state_v1`.
  Older builds' fields (matches, notifications, super-likes) are ignored; a
  stored `likesRemaining` is carried into the new like quota.
- Loaded **once** at startup and **validated field by field** (`lib/parse.ts`),
  including every Duo, message, activity run and moment: malformed or partial
  data is repaired or dropped, never allowed to crash rendering. A screen that
  still fails is caught by an `ErrorBoundary` that offers "Try again" and
  "Clear demo data".
- The onboarding draft is saved separately (`state/onboardingDraft.ts`,
  `campus_crush_onboarding_draft_v1`) so a refresh resumes the questions.
- Photos uploaded from the device are kept apart from the state
  (`photoStore`, `campus_crush_photos_v1`): profiles and drafts hold a short
  `local-photo:<id>` reference, so saving the state stays cheap. After startup,
  stored photos that no saved profile, account or draft references are pruned.
- Settings → "Developer: reset discovery demo" clears discovery history,
  matches, Duos and filters and refills likes, keeping the profile and plan.

### Accounts, logging out and logging in

There are no passwords: owning the college email is the credential, proven with
a one-time code (`otpService`) at sign-up and at every login.

- **Sign-up** verifies the email (code or Google), then the human check; its
  last step calls `beginVerifiedSignup(email)`, which opens the account
  (`authService.openAccount`). Finishing onboarding attaches the profile, with
  the email on it (`completeOnboarding`).
- **Log out** (Settings) saves the student's whole state with their account as
  opaque `progress` (`authService.saveProgress`) and leaves this device signed
  out. **Log in** (`/login`: email → code) calls `logInWithVerifiedEmail`, which
  restores that progress through the same validation as startup
  (`parseAppState`): profile, plan, matches, Duos. An email with no account
  gets "No account for that email" and can continue into sign-up already
  verified; signing up with an email that already has a profile logs in.
- **Erase all demo data** (Settings → Developer) is the full reset: accounts,
  state, drafts and this device's confessions.
- `accountEmail` is the signed-in student's verified email (Settings shows it).
  Profiles saved before accounts existed fall back to the email they signed up
  with; one with none says "Not linked", and logging it out ends it.

## Onboarding

The questions are data: `STEPS` in `config/onboarding.ts` drives the shell's
progress bar, the chapter breaks and the preview's "Edit your profile" rows, so
adding or merging a question is a config change plus a case in `QuestionStep`.
Answers live in one `OnboardingData` draft that survives a refresh, and each
step's rule is a branch of `isStepComplete` (pure, in `lib/onboarding.ts`).

There are 16 questions. Several carry more than one answer or need care:

- **Name & username.** The handle is suggested from the name and checked through
  `usernameService` while the student types; `lib/username.ts` holds the shape
  rules (lowercase, `a–z 0–9 . _`, 3–20, starts with a letter) and the
  suggestions. Because "is it free?" is a question only a service can answer,
  the step reports upward through `onBlockedChange` and Continue waits for it.
- **College & course.** College, program, year, semester and graduation year on
  one screen. The college arrives already filled in from the verified college
  email; the semesters offered are only the ones the chosen year covers
  (`semestersForYear`), and the graduation year is suggested from that same
  answer (`suggestedGraduationYear`) until the student picks their own.
- **Where are you based?** The city, pre-filled with the campus's
  (`CAMPUS_CITY`), and optionally where they stay around campus (Hostel, PG
  nearby, Day scholar…). Cards show it as one line via `lib/place.ts`: "MITS
  Gwalior · Hostel", with the city only when it isn't the campus's own.
- **What brings you here?** Relationship intent, as a radio group of eight
  (arrow keys move the choice) plus "Say it your way" for their own words
  (`WrittenAnswerEditor`, 100 characters, Save / Cancel / Remove). It's stored
  as a stable id (`IntentId`, e.g. `slow_burn`) — or `"custom"` plus
  `customIntention` — never as the words on screen, which live in
  `config/onboarding.ts`. `lib/intent.ts` turns ids back into words and moves
  older saved answers (stored as labels) onto the current ids. Intent is
  context, never a filter: nobody's answer hides them from anyone.
- **What's a red flag for you?** One to five behaviours that don't work for
  them, one of which can be written in their own words (it counts toward the
  five). **Private**: stored on their profile for later and shown nowhere —
  not on their profile, not in the preview, not on any card.

Every question that offers a list ends with `AddOwn` (or, for intents and red
flags, a written answer), so a student is never forced into someone else's
categories.

## Discovery

- **Shared context** (`lib/sharedContext.ts`) compares the viewer's onboarding
  answers with another student's: shared hangout ideas, interests, intention,
  campus rhythm, program, year and vibe. Signals are ranked by an internal
  weight; the UI only ever shows a few, as human sentences
  (`getWhyYoureSeeingThem`, `whySummary`, `sharedChips`). There is no score.
- **The queue** (`lib/discovery.ts`) excludes anyone liked, passed, blocked or
  matched, applies the filters, and orders by the hidden relevance score with a
  stable tie-break. Each profile has a fixed card layout (`cardVariantFor`:
  photo-, prompt-, shared-context- or gallery-led).
- **Likes** spend the plan's quota (`lib/likeQuota.ts`: 7/week free, 25/week
  Crush+, 100/month Crush+ Monthly; periods refill locally). Passing, viewing
  and Duos never spend it. At zero, Like explains and offers Crush+; browsing
  continues.
- The card stack fills the height between the header and the action bar;
  container queries on `.swipe-deck` trim secondary lines on short screens.

## Duos: rooms, activities and moments

A `Duo` (`types/duo.ts`) holds everything two people have together: the
conversation, activity runs, shared moments, a suggested conversation starter,
an optional saved plan, the music queue and screening state, invitations, the
simulated partner's pending events and which rooms have been visited. Duo views
(attention badges, Matches sections, what to resume, presence lines) are derived
in `lib/duo.ts`; nothing is duplicated in storage.

**Rooms** (`config/rooms.ts`) are the ways to spend time together: Music,
Movie, Games, Questions, First Hangout, Campus and Shared Moments. Music, Games
and Questions are offered to a brand-new Duo; the rest appear once it has done
something. `lib/duoRecommendations.ts` picks the featured room and orders the
rest, always with a plain reason ("You both picked coffee") — never a score.
Each room is a screen in `components/duo/rooms/`, opened through
`pages/duo/DuoRoom.tsx` with a card→room launch animation.

Duo state transitions live in `state/duo/`: `model.ts` (the Duo itself, runs,
moments, scheduling), `activities.ts` (start/answer/lock/reveal per activity),
`rooms.ts` (entering and leaving rooms, the queue, playback, reactions,
invitations, message reactions) and `scheduler.ts` (what the simulated partner
does next, and when). `state/social.ts` applies whatever is due.

Activities follow one framework:

- Metadata in `config/activities.ts`, content in `data/duoActivities.ts`,
  rules in `lib/activities.ts` (question choice, results, moment text, starter).
- One run type per activity in `types/duo.ts` with statuses
  `inProgress → waitingForPartner → readyToReveal → completed`.
- A screen per activity in `components/duo/activities/`, registered in
  `pages/duo/DuoActivity.tsx`, using `ActivityShell` and `RevealCountdown`.
- Completing a run records a `SharedMoment` and may leave a
  `ConversationStarter` that the chat offers (never sends).

**To add an activity:** add its kind to `ActivityKind`, a run type and parser
case, an entry in `config/activities.ts` (with its room), its content, and a
screen in `SCREENS`. Duo home, rooms, Matches and moments pick it up.

**To add a room:** extend `DuoRoomId`, add it to `ROOMS` and `ROOM_ORDER`, give
it an icon and a screen in `DuoRoom.tsx`.

The other person in a Duo is simulated by `MockDuoPartnerService`: choices lean
on their own profile answers, "later" partners answer activities after a delay
(so waiting and reveal states can be seen), and chat replies stop after a few.
They also join you in rooms, follow what's playing, react to tracks, add to the
queue and invite you somewhere — each as a `PartnerEvent` queued on the Duo with
a due time, applied by the one scheduler in `AppProvider`. Every commit
publishes `duo:*` events through `duoSync` (`LocalDuoSync` today), which is
where a real-time transport would attach.

**Shared moments** are only recorded for things that actually happened together
(a reveal, both loving the same song, a film chosen, a plan agreed) — never for
opening a screen. Each carries its room, kind, title, detail and the run it came
from, and the moments wall reads them straight off the Duo.

All storage access goes through `services/storage.ts`, which tolerates
unavailable or full storage.

## The landing page

`src/landing/` is the public website a signed-out visitor sees at `/`, for
example after following a link from a campus poster. It is one page with
in-page anchors (How it works · Duo · Safety · Plans). Every button leads into
the app: **Join** opens `/signup`, **Log in** opens `/login`.

- **It's a website, not the app.** It renders outside `MobileFrame`, the window
  scrolls, and responsive `sm:`/`md:`/`lg:` variants are expected here (phones
  first). `useLandingDocument` lets visitors pinch-zoom and turns on smooth
  anchor scrolling (not under reduced motion), then gives the app its own
  viewport back when they move into it.
- **It shows the real product.** The story (Aarushi, the viewer "Abhay", what
  they share) comes from bundled profiles and the real `getSharedContext`, and
  the Discover beat uses the app's own `ProfileCardFace`. `PhoneFrame` renders
  app-sized screens (375×812) scaled to fit, marked `inert` and described by
  one label, so they're a picture to screen readers and keyboards.
- **Honest copy.** No stats, testimonials, partner logos or "AI matching",
  and no scores, streaks or leaderboards. Plans are read from `config/plans.ts`,
  and only likes are counted. There are no Privacy, Terms or Contact links
  because those pages don't exist yet.
- **Its own look.** Type scale, spacing, easing and springs live in
  `landing/tokens.ts`. Headlines mark their italic accent with `*asterisks*`
  (`Headline`). There's no Three.js or smooth-scroll library: they cost a phone
  on campus data more than they add. Depth is CSS 3D (the hero tilt, the room
  cards flipping).
- **Nothing animates where nobody can see it.** The hero film and the room tour
  advance only while on screen, the closing section's light pauses off screen,
  and photos use `Face` (lazy, no shimmer) rather than `Photo`, whose loading
  shimmer would run forever on a lazy image that hasn't loaded. Each section
  plays its entrance once.
- **Built for a phone on mobile data.** This is the page a campus poster sends
  people to, so most visitors arrive on a phone, often on a slow connection:
  - *The hero paints first.* `useAfterFirstPaint` builds the rest of the page
    right after the first paint, in a transition (small slices that never hold
    up a frame or a tap). A link to a section (`/#plans`) lands once it exists.
  - *Off screen isn't laid out.* Every section after the hero sits in `Later`
    (`content-visibility: auto`, with its measured height held in its place), so
    the browser skips laying out and painting it until the visitor nears it —
    which also keeps the fonts' arrival cheap, since only what's on screen is
    re-set in them.
  - *Photos are sized for where they're shown.* The demo photo services serve any
    size; `landing/photos.ts` asks for one of two widths (thumb 240, card 640),
    so each photo is fetched once however many places show it. The app's card
    loads a whole gallery up front, so the hero's phone gets only each person's
    first photo, and the Discover section's flip-through card mounts only when
    the visitor is about a screen away.
  - *The phone frame never forces a layout.* `PhoneFrame` scales its screen from
    a ResizeObserver (which reports after the browser's own layout) and sets the
    scale directly on the element.
  - On a phone over slow 4G with the CPU slowed 4×, the first visit downloads
    about 470 KB before scrolling (about 1.2 MB before) and first paints in
    2–3 s (4 s before).

## Services (the backend boundary)

Screens never call a provider directly. They import instances from
`services/index.ts`, the composition root, and depend only on the interfaces:

| Service                      | Interface                                 | Current implementation              |
| ---------------------------- | ----------------------------------------- | ----------------------------------- |
| `authService`                | `auth/AuthService.ts`                     | `LocalAuthService` — accounts on this device, passwordless |
| `otpService`                 | `otp/OtpService.ts`                       | `MockOtpService` — fixed code `123456`, no email sent |
| `googleAuthService`          | `google/GoogleAuthService.ts`             | `MockGoogleAuthService` — simulated chooser |
| `collegeVerificationService` | `college/CollegeVerificationService.ts`   | `DomainCollegeVerificationService` — email-domain check |
| `livenessService`            | `liveness/LivenessService.ts`             | `MockLivenessService` — timed script, always passes |
| `profileRepository`          | `profiles/ProfileRepository.ts`           | `LocalProfileRepository` — bundled profiles |
| `usernameService`            | `username/UsernameService.ts`             | `LocalUsernameService` — handles taken by the bundled students and the confessions wall |
| `confessionService`          | `confessions/ConfessionService.ts`        | `LocalConfessionService` — bundled campus posts plus this device's posts, loves and reports |
| `duoPartnerService`          | `duo/DuoPartnerService.ts`                | `MockDuoPartnerService` — the simulated other person in a Duo |
| `duoSync`                    | `duo/DuoSync.ts`                          | `LocalDuoSync` — publishes `duo:*` events in this tab only |
| `musicService`               | `music/MusicService.ts`                   | `MockMusicService` — demo tracks synthesised in the browser |
| `movieService`               | `movie/MovieService.ts`                   | `MockMovieService` — demo screenings drawn in the browser |
| `photoStore`                 | `photos/PhotoStore.ts`                    | `LocalPhotoStore` — uploaded photos in this browser's storage |

Mocks add small delays (`services/latency.ts`) so the UI shows its real loading
states. `OtpService.demoCode` is only set by the mock, so the "Demo code" hint
disappears automatically once a real provider is plugged in.

There is no streaming and nothing licensed: `MockMusicService` synthesises its
tracks with Web Audio (`services/audio/SynthPlayer.ts`) and `MockMovieService`
draws its "screenings" on a canvas with a quieter score. Both say so in the UI
through `sourceLabel`, and both are behind player interfaces a real provider
(with its own licensing and sign-in) could implement. Nothing plays until a tap.

### Plugging in a real backend

1. Implement the interface, e.g. `class ApiOtpService implements OtpService`.
2. Swap the instance in `services/index.ts`. UI code doesn't change.
3. Configuration for real providers should come from `import.meta.env.VITE_*`
   read inside the implementation, with a clear error if missing. Never commit secrets.

Likes, matches, Duos, messages and activity answers currently live in the local
store. When a real API owns them, keep the transitions in `state/social.ts` as
the client-side model and have `AppProvider` call a service for each action;
`DuoPartnerService` is the seam where real-time partner events would arrive.

`LocalAuthService` keeps accounts (profile plus saved progress) in this
browser's `localStorage`, and "verification" is the mock one-time code. It
drives the prototype's sign-up, log out and login, and is **not** an
authentication system: a real one issues sessions from a server once the code
is checked there, and keeps the progress server-side.

## Types and data

- Domain types live in `src/types/` (`DiscoveryProfile`, `UserProfile`, `Duo`,
  `Message`, `DuoActivityRun`, `SharedMoment`, `DiscoveryPreferences`,
  `LikeQuota`, `Plan`, `OnboardingData`, …). Import them with `import type`.
- Everyone's profile uses the onboarding answer vocabulary
  (`config/onboarding.ts`): the viewer's answers, the mock students, Edit
  profile and the discovery filters all draw from the same lists, so shared
  context compares like with like and edits flow into Discover and Duo.
- Mock students (`data/profiles.ts`, all fictional, all at the configured
  college) are authored with literal types, so a typo in an interest, vibe,
  rhythm, hangout, program or year is a compile error. The college name comes
  from `config/campus.ts`.
- **Custom answers.** Every choice question in onboarding (program through the
  second prompt) and in Edit profile ends with "Add your own" (`AddOwn`), so a
  student can answer in their own words. Typed answers are tidied and matched
  case-insensitively against the list first (typing "coffee" picks "Coffee");
  anything new is stored as a plain string like any other answer, and written
  prompts get the built-in prompts' trailing "…" (`lib/customAnswers.ts`,
  `hooks/useCustomOptions.ts`). Custom answers show on the profile but only
  count as shared context when someone else wrote exactly the same thing.
- **Photos** can be uploaded from the device (`PhotoGrid`): each is decoded
  upright, scaled to at most 1080 px and re-encoded as JPEG (`lib/image.ts`),
  then kept by `photoStore`. "Add a demo photo" still adds a stock photo.

## Base44 removal

The project was generated on Base44. Removed: `@base44/sdk`,
`@base44/vite-plugin` (it also supplied the `@/` alias, now in
`vite.config.ts`), the SDK client and app-params, the Base44 auth context that
called the Base44 API on every startup, Base44-only pages (login, register,
password reset, OAuth consent), the Base44/Wix image components, the `base44/`
config folder, the `VITE_BASE44_*` variables, and ~30 unused packages. Nothing
at runtime, in configuration or in the lockfile depends on Base44.

## Conventions

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`).
  No `any`, no `@ts-ignore`.
- Photos render through `Photo` (shimmer, fade-in) or `SafeImage`, both of
  which fall back to a local placeholder if a remote image fails. Both go
  through `useImageFallback`, which also resolves uploaded (`local-photo:`) photos.
- Sheets use `BottomSheet` (backdrop, spring, Escape, focus handling, scroll lock).
- **Contrast (WCAG AA).** Brand coral (`--primary`) reads 3.2:1 on cream: fine
  for fills, icons and large display type, not for small text. Small coral text
  uses `text-primary-ink`, gold text `text-gold-ink`, a coral fill carrying white
  words `bg-primary-strong` (or `gradient-rose-deep`), errors `text-destructive`,
  success `text-emerald-700`. These utilities live in `src/index.css`, not
  `tailwind.config.ts`, so a running dev server picks them up.
- **Zoom stays on.** The viewport allows pinch-zoom (`touch-action:
  manipulation` stops accidental double-tap zoom). Text fields are 16px or
  larger, or iOS zooms into them on focus.
- Tap targets are 44px where the layout allows it, and never under 24px
  (links inside running text excepted).
- Reading pages (Help, Privacy, Community guidelines) use `DocumentPage`,
  `DocSection` and `Faq` (`components/layout/DocumentPage.tsx`), and state only
  what the app actually does.
- Each bundled student's face photo (`faceImage` in `data/profiles.ts`) must
  plausibly be them and be used by nobody else, including the demo photo pools.
- Motion: springs in `lib/motion.ts`; micro 0.12–0.22 s, standard 0.2–0.4 s,
  major 0.4–0.7 s, Match Moment and reveals 0.7–1.4 s. Every animation checks
  `useReducedMotion()` and falls back to short fades.
- One motion vocabulary: chosen options fill in with `SelectionFill` (chips,
  cards, pills); lists arrive as a `Rise` cascade; headlines of big moments rise
  word by word with `RevealText`; celebration screens sit on an `Aurora`.
- The onboarding finish (`Celebration`) is choreographed in beats: the logo
  lands with a glow and two ripples, hearts bloom out of it (canvas-confetti),
  the headline rises and the name arrives in gold, then it moves on by itself
  (or on a tap) into plan selection.
- Timers that must not outlive a screen use `useTimeouts()`.
- Fonts are served from `public/fonts`, not Google Fonts: Fraunces (upright and
  italic) and Inter, both under the SIL Open Font License, as variable woff2
  files split into Latin and extended Latin, with `@font-face` rules at the top
  of `src/index.css`. The three the first screen sets text in are preloaded at
  low priority in `index.html`. Extended Latin downloads only when a character
  needs it (₹ does). To add a style, add its woff2 for both subsets and a rule
  for each. Running locally without internet, the app now keeps its type.
- Before committing: `npm run lint` and `npm run build`.

## Keeping it smooth

Motion is tuned to hold 60 fps with the CPU throttled 4× (a mid-range phone).
These rules keep it that way:

- **Animate only `transform` and `opacity`.** Progress bars use `scale-x`,
  toggle knobs use `translate-x`, and the shimmer slides a band with `transform`.
- **Never give a framer-animated element a CSS transition on `transform`**
  (Tailwind's `transition`, `transition-all`, or the `tap` class). The two
  fight over every frame and presses stutter. Use `transition-colors` or a
  specific property list.
- **No `backdrop-filter` over moving or scrolling content** (nav bar, headers,
  cards, sheet backdrops): it is re-rendered every frame. Use near-opaque
  backgrounds; headers turn solid on scroll (`useScrolledPast`).
- **No large `blur()` glows.** Use the `.glow` utility (a radial gradient in
  the current text colour).
- **Don't use framer `drag` or `layout` on elements that re-render**: both
  attach layout projection, which forces page-wide reflows on each render. The
  swipe card and the photo gallery drive motion values from `onPan` instead.
- **Keep work off animation frames.** Swipe/undo commits and route changes run
  as React transitions (`startTransition`, `v7_startTransition`); heavy sheet
  content renders a frame after opening (`useDeferredMount`); cards are
  memoised with stable callbacks (`useStableCallback`); state is saved to
  storage in idle time and flushed when the page hides; photos decode async.
- **CSS entrance animations go on a wrapper** (`Rise`), never on an element
  framer-motion also transforms: a finished CSS animation keeps its final
  `transform` and would silently override framer's.
- **Confetti draws in a web worker** (canvas-confetti `useWorker`), started a
  beat after the celebration mounts. Its heart shape passes a precomputed
  matrix; without one the library samples 250,000 points on the main thread.
- **Media players warm up after the room has arrived, not under the button.**
  Opening an `AudioContext` blocks the main thread for a few hundred ms, so the
  Music and Movie rooms call `player.prepare()` through `whenSettled`
  (`lib/idle.ts`) once the entrance is over, and `player.release()` on the way
  out. Idle time exists *during* an animation — animations run off the main
  thread — so work heavy enough to freeze one has to wait for it to finish.
- **Playback drives motion values, not state.** The progress bars read
  `player.position()` on each frame into a `useMotionValue`; the clock label
  ticks twice a second. The screening canvas draws at 30 fps while playing and
  4 fps while paused.
- Springs are near critically damped (`lib/motion.ts`) so nothing wobbles.

## Known issues and prototype limits

- **Splash never shows.** Before onboarding, `/` is the landing page. After
  it, the `index` (Discover) route outranks the `/` Splash route, so `/` shows
  Discover directly. To show the splash, delete the `index` route in
  `app/AppScreens.tsx`.
- **Accounts live on this device.** Logging out and back in restores
  everything, but only in the same browser: a new phone starts fresh. The
  Privacy page says so.
- Theme (dark mode), incognito, read receipts and the notification toggles are
  stored but not applied yet (muting a Duo does hide its badge).
- Reports stay on the device; nothing is sent anywhere.
- Uploaded photos live in this browser's `localStorage` (about 5 MB per site;
  each photo is kept under ~350 KB). If it fills up, the upload says so and
  nothing else is affected. A real build uploads them to object storage.
- Past matches only contain Duos you unmatched; a Duo never goes "inactive" on
  its own yet.
- **A Duo's "real time" is simulated.** The partner's joins, replies, reactions
  and invitations are `PartnerEvent`s scheduled on the device and applied by one
  timer; `LocalDuoSync` publishes `duo:*` events inside this tab only. Nothing
  reaches another device, and pending events are dropped when the state loads.
- **The confessions wall is on this device.** The campus posts are bundled;
  what you post, love or report is kept in this browser
  (`campus_crush_confessions_v1`) and "Reset demo" clears it. A report hides a
  post for you; a real build sends it to moderation. Posts that tag an
  @handle or carry an email address or phone number are held back.
- **Red flags are collected, not used.** They're kept on the profile, private,
  for future preference features; nothing reads them yet.
- **The "What they're looking for" filter is still there.** It's the viewer's
  own opt-in narrowing in Discovery preferences (now keyed by intent id); a
  student's intent never hides them by itself.
- **Media is demo media.** Tracks are synthesised with Web Audio and a
  "screening" is a canvas animation with a quiet synth score — there is no
  streaming, no external account and nothing licensed. The room says so.
