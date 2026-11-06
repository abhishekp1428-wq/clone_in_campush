# Architecture

Campus Crush is a **mobile-only** React + TypeScript app on top of the FastAPI
backend in `../backend` (documented in `../docs/production/`). The server owns
accounts, sessions, college and human verification, the profile and onboarding,
photos, Discover, likes, the like quota, plans, matches, and the Duo's
conversation, activities and rooms (invitations, the music queue, reactions,
the film and shared play/pause/seek): the app shows what it says and never
decides those on the device. Still on the device: the list of a Duo's moments
(until Phase 16) and Confessions (see "What is still local"). Nothing on the
device acts for the other person in a Duo. The one exception to mobile-only is the public
landing page (`src/landing/`), a responsive website shown to signed-out
visitors at `/`.

Stack: React 18, TypeScript (strict), Vite 8, React Router 7, Tailwind CSS 3,
framer-motion 11, lucide-react icons, Radix Toast; Vitest and Testing Library;
Playwright (Edge) for the end-to-end specs in `e2e/`.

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

After onboarding the app has five tabs, and nothing else in the bottom nav:

- **Discover** — people you haven't connected with yet. One card at a time,
  ordered by shared context, with Pass · Undo · Like · View. The only way to
  find people: there is no directory or search. The screen never scrolls; the
  card takes the height that's left.
- **Matches** — at the top, **people who like you** (like one back from their
  profile and it's a match at once); then the people you've mutually liked,
  sorted into New matches, Active Duos, Conversations and (collapsed) Past
  matches.
- **Campus** — today's photos from everyone at the college, by name and face
  this time. Every photo sits in the same **4:5 frame** (tap for the whole photo;
  Crop in the composer chooses what's in the frame, before upload). Double-tap to
  like one (**only its author sees how many did**),
  report one, or ask whoever posted it to a round of This or That. The circles
  at the top play the same posts as **stories**: 5 seconds each, one person after
  another, tap to skip, hold to pause, swipe sideways or down. A post
  disappears 24 hours after it's shared; the game is played live and never
  saved. It's the one place with no matching in it: nothing you do there
  becomes a like, a match or a Duo.
- **Confessions** — the campus wall. Everyone posts under their **username,
  never their name**; posts can be loved, reported, or deleted by their author.
  A handle doesn't link to a profile, so it's as far as it goes.
- **Profile** — you: profile, edit, preferences, likes & plan, settings.

A **Duo** is the private space two matched students share, entered from a match
(never a tab): a home, seven rooms to do things in, a conversation and the
moments you've collected. A like on someone who already likes you makes the
match on the server, and the app opens its Duo. Nothing in a Duo is public — no scores, levels, streaks or
rankings, and nothing is shared outside the two of them.

## Routing

Paths live in `app/routes.ts` (`ROUTES`, `duoPath`, `duoChatPath`,
`duoRoomPath`, `duoActivityPath`, `duoMomentsPath`, `campusGamePath`); never
hard-code path strings.

| Path                          | Screen                        | Access              |
| ----------------------------- | ----------------------------- | ------------------- |
| `/welcome`                    | Welcome                       | public              |
| `/signup`                     | Sign-up wizard                | public              |
| `/login`                      | Login                         | public              |
| `/onboarding`                 | Onboarding → plan choice      | public              |
| `/`                           | Landing page before onboarding; Campus after | public |
| `/discover`                   | Discover (`?view=<id>` opens a profile) | finished onboarding |
| `/matches`                    | Matches (`?view=<id>` opens a profile) | finished onboarding |
| `/campus`                     | Campus feed                   | finished onboarding |
| `/campus/game/:gameId`        | A live Campus game (full screen) | finished onboarding |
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
    campus/    Post card, story viewer, the New post composer, actions sheet, invite banner
    duo/        Duo header, settings sheet; home/ holds the Duo home's parts (hero, first-Duo
                welcome, invitations, experiences, conversation preview, moments wall),
                rooms/ a screen per room (music/ and movie/ hold their players and art),
                moments/ the moment cards and detail, activities/ the activity shell, the
                3·2·1 reveal and one screen per activity
    safety/     Report and block flows
    plan/       Plan card (onboarding + Plan page)
  services/     Service interfaces, their HTTP implementations (api/ is the typed client) and
                the local ones still in use for Duos, Duo media and confessions (see below)
  state/        AppProvider/useApp, social.ts and duo/ (pure Duo transitions), persistence
  types/        Domain types (single source of truth)
  data/         Bundled students (landing and welcome illustrations only), Duo activity
                content, the simulated partner's scripts
  config/       Product configuration (campus, onboarding, discovery filters, plans, activities)
  hooks/        useDiscoverDeck, useViewedCard, useLikesReceived (the server's Discover),
                useTimeouts, useImageFallback, useCustomOptions, useOverlayParam,
                useBackNavigation, useSimulatedLoad (the Duo home only)
  lib/          Pure helpers: shared-context wording, card layouts, Duo views and room
                recommendations, activity rules, media lookups, custom answers, username
                rules, intents (ids ↔ words, old answers migrated), the place line
                ("MITS Gwalior · Hostel"), confession rules, like-quota wording, dates, parsers,
                motion presets, idle scheduling; image.ts prepares uploaded photos
  landing/      The public landing page (see "The landing page"): sections/ one file per
                beat of the page, screens/ the app screens shown inside its phone, components/
                its own primitives (PhoneFrame, Headline, CtaLink, Face…), data.ts the demo
                story it tells, tokens.ts its type scale, spacing and motion
```

Dependencies flow one way: `pages → components → state/services → data/config/lib → types`.
Services never import UI.

## State

`state/AppProvider.tsx` holds the global state and exposes it through `useApp()`.
Most of it is a view of the server:

- **The session.** On startup the provider asks `authService.currentSession()`
  (the server's HttpOnly cookie). A 401 from any request signs the app out
  (`onUnauthorized` in `services/api`).
- **The student's own data:** the profile (`profileService`, refreshed every 20
  minutes so its signed photo URLs stay fresh), Discover's "Show me" and filters
  (`discoveryService`), the like quota and plan (`likesService.quota()`, asked
  again when the period ends and every 15 s after a failure) and the matches
  (`likesService.matches()`, every page), which are the student's Duos.
- **Which Duos exist, and each one's seen and mute state, are the server's.** A
  Duo's id is its match's id. `refreshMatches` keeps the device's Duos in step
  (`withServerDuo`: adds missing ones, renames any saved under the old
  `duo-<profileId>` id, takes mute from the server, only moves seen times
  forward) and ends those the server no longer has open. Opening a Duo asks the
  server about it (`syncDuo`: `duoService.get`); a 410 ends it here. "Seen" is
  sent a few seconds after the first look (`duoService.markSeen`); mute is saved
  on the server and the switch moves back if that fails.
- **The conversation is the server's** (`chatService`, Phase 13): `DuoChat`
  loads it (`openConversation`) and marks it read (`readConversation`); sends
  are optimistic ("sending" → "sent"/"failed", "tap to retry" resends the same
  client id); `message:new`, `message:reaction`, `message:read`,
  `message:removed` and `typing` arrive over the live connection. Matches and
  the Duo home read each Duo's `conversation` summary (last message, unread).
  Messages are never saved on the device.
- **Activities are the server's** (`activityService`, Phase 14): the Duo loads
  its runs when it opens (`loadActivities`), each screen starts or resumes its
  run (`useRun`: the server picks the questions) and seals answers with a
  command id (a retry never answers twice). Every run is as the viewer may see
  it: the other person's answers only once revealed. `activity:*` events keep
  runs current; `activity:answered` and `activity:ready` carry no answer, so the
  app re-reads that run. Runs are never saved on the device; a finished run
  leaves its moment (under the server's id) and a starter.
- **The rooms are the server's** (`roomsService`, Phase 15): they load with
  the Duo (`loadRooms`) and stay current through `invitation:*`, `queue:added`,
  `track:reaction`, `scene:reaction` and `media:state`. Play, pause, seek, select
  and next go over the socket (`media:command`, REST when it's down) and show at
  once as the next version (`withCommand`); the server's state then wins (the
  higher version). `useSharedPlayback`, in the Duo layout, keeps the device's
  players with the shared state once the viewer has tapped play.
- **The social state, still on this device** (per student): moments, room
  visits, the subtitles choice and a few one-time flags. Duos saved by a
  build before Phase 14 held what the simulated partner "did"; that history is
  cleared once (`parseDuo`, the `sealed` mark).

Discover's deck isn't in the provider: `useDiscoverDeck` pages the server's
feed, `useViewedCard` loads one profile for the profile view, and
`useLikesReceived` lists the people who like you.

The Duo rules are pure functions in `state/social.ts` and `state/duo/`
(`withActivityRun`, `withServerMessages`, `applyDue`, …): each takes the state and an
explicit `now` and returns the next state. The provider keeps the social state
in a ref mirrored to React state. Invitations expire on the server.

Persistence (`state/persistence.ts`):

- Settings and the social state are saved to `localStorage` per student
  (`userScopedKey`), in idle time and when the page hides.
- They are loaded once per session and **validated field by field**
  (`lib/parse.ts`), including every Duo and moment:
  malformed or partial data is repaired or dropped, never allowed to crash
  rendering. A screen that still fails is caught by an `ErrorBoundary` that
  offers "Try again" and "Clear this device's Duos".
- Fields from earlier builds are ignored: likes, the quota, the plan, passes,
  blocks, preferences, the prototype's on-device accounts, drafts and photos
  all live on the server now, and `services/storage.ts` removes retired keys.
- Settings → This device: "clear Duos on this device", and "log out and clear
  this device" (everything this app saved in this browser; the account stays).

### Accounts, sessions, logging in and out

There are no passwords: owning the college email is the credential, proven
with a one-time code the server emails (`otpService`), or a Google ID token for
campuses on Google Workspace (the button shows only when the server enables it).

- **Sign-up:** email → code → the server records the college the address
  proves → the live check (`livenessService`: Amazon Rekognition Face Liveness
  when deployed, the server's local stand-in in development) → onboarding.
  Route guards follow the session's flags (`RequireHumanVerified`,
  `RequireOnboarding`); every endpoint checks the same things again.
- **Log out** ends the server session. The device keeps the student's Duos for
  when they come back. **Log in** is email → code, and everything on the server
  comes back on any device.

## Onboarding

The questions are data: `STEPS` in `config/onboarding.ts` drives the shell's
progress bar, the chapter breaks and the preview's "Edit your profile" rows, so
adding or merging a question is a config change plus a case in `QuestionStep`.
Answers live in one `OnboardingData` draft that `profileService` saves on the
server as the student goes, so a refresh or another device resumes it. Each
step's rule is a branch of `isStepComplete` (pure, in `lib/onboarding.ts`), and
finishing sends every answer, which the server checks again.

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

- **The deck is the server's** (`discoveryService.feed`). Who can be seen is
  decided there: the same campus, a verified account with a finished profile
  and a photo, and no block either way. People already passed on, liked or
  matched are left out, and "Show me" and the filters narrow the rest. The
  order and the reasons come back as `{kind, values}` signals.
  `lib/sharedContext.ts` words them ("2 shared interests", "You both chose
  Campus walk"). There is no score. Pages of 10 carry an encrypted cursor, and
  `useDiscoverDeck` asks for the next page before the deck runs out.
- **Pass** (with Undo of the last pass), block, unblock and report are server
  calls. The card leaves at once and comes back if the call fails.
- **Likes** (`likesService.like`) spend one of the plan's likes on the server (7 a
  week on Free, 25 a week on Crush+, 100 a month on Crush+ Monthly), which also
  detects a mutual like and makes the match. The app shows the count it gets
  back and never decides whether a like is allowed. At zero, Like explains when
  likes refill, and browsing continues. Passing, viewing and Duos never spend a
  like. Paid plans can't be bought yet.
- Each card has a fixed layout (`cardVariantFor` in `lib/discovery.ts`: photo-,
  prompt-, shared-context- or gallery-led).
- The card stack fills the height between the header and the action bar;
  container queries on `.swipe-deck` trim secondary lines on short screens.

## Duos: rooms, activities and moments

A Duo opens for a match the server made, under the match's id; who is in it,
whether it's still open, each person's seen and mute state, the conversation,
the activities and the rooms are the server's.

A `Duo` (`types/duo.ts`) holds everything two people have together: the
conversation, activity runs, shared moments, a suggested conversation starter,
an optional saved plan, the music queue and screening state, invitations and
which rooms have been visited. Duo views
(attention badges, Matches sections, what to resume, presence lines) are derived
in `lib/duo.ts`; nothing is duplicated in storage.

**Rooms** (`config/rooms.ts`) are the ways to spend time together: Music,
Movie, Games, Questions, First Hangout, Campus and Shared Moments. Music, Games
and Questions are offered to a brand-new Duo; the rest appear once it has done
something. `lib/duoRecommendations.ts` picks the featured room and orders the
rest, always with a plain reason ("You both picked coffee") — never a score.
Each room is a screen in `components/duo/rooms/`, opened through
`pages/duo/DuoRoom.tsx` with a card→room launch animation.

Duo state transitions live in `state/duo/`: `model.ts` (the Duo itself,
moments), `activities.ts` (server runs merged in, and what a finished run
leaves: its moment's words, a starter, a song swap's queue, the chosen film),
and `rooms.ts` (the server's rooms merged in: invitations, the queue, reactions
and the moments they keep, shared playback, the viewer's own command shown at
once, room visits and subtitles).

Activities follow one framework:

- Metadata in `config/activities.ts`; content in `data/duoActivities.json`, the
  one package the server reads too (its copy, `backend/app/modules/activities/content.json`,
  must stay byte-identical: a backend test checks); `data/duoActivities.ts`
  gives it types. `lib/activities.ts` words results, moments and starters.
- The server picks questions, seals answers and decides reveals and moments
  (`backend/app/modules/activities/rules.py`). One run type per activity in
  `types/duo.ts`, as the viewer may see it, with statuses
  `inProgress → waitingForPartner → readyToReveal → completed` computed by the
  server for the viewer.
- A screen per activity in `components/duo/activities/`, registered in
  `pages/duo/DuoActivity.tsx`, using `useRun`, `ActivityShell` and
  `RevealCountdown`.
- A finished run's `SharedMoment` is the server's (one per run); it may also
  leave a `ConversationStarter` that the chat offers (never sends).

**To add an activity:** add its kind to `ActivityKind` (app and server), its
content to the JSON package (then copy it to the server), its rules and view to
`rules.py`, its DTO to `schemas.py` and `toRun`, an entry in
`config/activities.ts` (with its room), and a screen in `SCREENS`.

**To add a room:** extend `DuoRoomId`, add it to `ROOMS` and `ROOM_ORDER`, give
it an icon and a screen in `DuoRoom.tsx`.

Nothing simulates the other person (since Phase 14): their messages, answers,
songs, reactions, invitations, play and pause, and presence come from the
server. The music and films are the demo catalogue (`data/demoCatalogue.json`,
the package the server reads too), made on the device by `DemoMusicService`
and `DemoMovieService`. Every commit publishes `duo:*`
events through `duoSync` (`SocketDuoSync`), which also turns the other person's
presence from the server into `duo:joined` / `duo:left`.

**The live connection** (`services/realtime/RealtimeClient.ts`, one WebSocket to
`/v1/realtime` per signed-in, verified student; protocol in
`docs/production/phase-12/EVENTS.md`): it reconnects with backoff, pings every
25 s, reports visibility, and re-joins the open Duo and room after every
reconnect. `AppProvider` keeps each Duo's presence from `presence:update`
(`presenceOf`; "Reconnecting…" while the socket is down), re-reads the matches
on `match:new` and after a reconnect, ends a Duo on `duo:ended`, and signs out on
`session:revoked`. `DuoLayout` joins the Duo's live room while it's open.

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

Screens never call the network or a provider directly. They import instances
from `services/index.ts`, the composition root, and depend only on the
interfaces:

| Service              | Implementation           | What it talks to |
| -------------------- | ------------------------ | ---------------- |
| `authService`        | `HttpAuthService`        | The session, Google sign-in, log out (`/v1/auth`) |
| `otpService`         | `HttpOtpService`         | Emailed one-time codes (`/v1/auth/email`) |
| `livenessService`    | `HttpLivenessService`    | The server's live-check sessions and decisions (`/v1/verification/liveness`) |
| `profileService`     | `HttpProfileService`     | The own profile, the onboarding draft and its completion, edits (`/v1/profile`) |
| `usernameService`    | `HttpUsernameService`    | Whether a handle is free |
| `mediaService`       | `HttpMediaService`       | Presigned uploads to object storage, processing status, the profile's photos (`/v1/media`) |
| `discoveryService`   | `HttpDiscoveryService`   | Feed, profile view, pass and undo, people who like you, blocks, reports, preferences, counts |
| `likesService`       | `HttpLikesService`       | Likes, the quota, matches, unmatch |
| `duoService`         | `HttpDuoService`         | A Duo's snapshot, seen, mute, and reports made inside it (`/v1/duos`, `/v1/reports`) |
| `campusService`      | `HttpCampusService`      | The Campus feed, likes, and the live games played from it (`/v1/campus`, `/v1/reports`) |
| `duoPartnerService`  | `MockDuoPartnerService`  | **Local preview**: the simulated other person in a Duo |
| `chatService`        | `HttpChatService`        | A Duo's conversation: pages, sends, reactions, read (`/v1/duos/{id}/messages`) |
| `settingsService`    | `HttpSettingsService`    | Settings the server keeps: read receipts (`/v1/me/settings`) |
| `realtime`           | `RealtimeClient`         | The live connection (`/v1/realtime`): presence, `match:new`, `duo:ended`, `session:revoked` |
| `duoSync`            | `SocketDuoSync`          | `duo:*` events: this tab's own, and the other person's presence from the server |
| `musicService`       | `MockMusicService`       | **Local preview**: demo tracks synthesised in the browser |
| `movieService`       | `MockMovieService`       | **Local preview**: demo screenings drawn in the browser |

Google's own script (`services/google/googleIdentity.ts`) is loaded by the
Google button, which shows only when the server has enabled Google sign-in.

There is no streaming and nothing licensed: `MockMusicService` synthesises its
tracks with Web Audio (`services/audio/SynthPlayer.ts`) and `MockMovieService`
draws its "screenings" on a canvas with a quieter score. Both say so in the UI
through `sourceLabel`, and both are behind player interfaces a real provider
(with its own licensing and sign-in) could implement. Nothing plays until a tap.

### The API client

`services/api/client.ts` is the only place that calls `fetch` for the API. It
sends requests to the same origin (`/v1`, proxied to the API in development),
with the session cookie, JSON, an `X-Request-ID` and a 15 s timeout. It retries
GETs after network or server errors, and writes only when they carry an
idempotency key. Problems (RFC 9457) become `ApiError`s with the server's
stable `code`, field errors and request id. `describeError` turns them into
words for toasts, and a 401 notifies `onUnauthorized`. Types come from
`schema.gen.ts`, generated from the backend's OpenAPI (`npm run api:types`).

## Types and data

- Domain types live in `src/types/` (`DiscoveryProfile`, `UserProfile`, `Duo`,
  `Message`, `DuoActivityRun`, `SharedMoment`, `DiscoveryPreferences`,
  `LikeQuota`, `Plan`, `OnboardingData`, …). Import them with `import type`.
  Service implementations map the API's DTOs onto them.
- Everyone's profile uses the onboarding answer vocabulary
  (`config/onboarding.ts`, kept equal to the server's catalogue by a backend
  test): the viewer's answers, other students, Edit profile and the discovery
  filters all draw from the same lists, so shared context compares like with
  like.
- Bundled students (`data/profiles.ts`, all fictional) only illustrate the
  landing page and the welcome screen. They are authored with literal types, so
  a typo in an interest, vibe, rhythm, hangout, program or year is a compile
  error.
- **Custom answers.** Every choice question in onboarding (program through the
  second prompt) and in Edit profile ends with "Add your own" (`AddOwn`), so a
  student can answer in their own words. Typed answers are tidied and matched
  case-insensitively against the list first (typing "coffee" picks "Coffee");
  anything new is stored as a plain string like any other answer, and written
  prompts get the built-in prompts' trailing "…" (`lib/customAnswers.ts`,
  `hooks/useCustomOptions.ts`). Custom answers show on the profile but only
  count as shared context when someone else wrote exactly the same thing.
- **Photos** (`PhotoGrid`): each is decoded upright, scaled to at most 2048 px
  and re-encoded as JPEG (`lib/image.ts`), then uploaded straight to object
  storage with a presigned form (`mediaService`). The server checks, strips,
  moderates and resizes it, and the grid follows its status (processing, ready,
  failed with a reason and Retry).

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
  which fall back to a neutral placeholder (never someone else's photo) if an
  image fails. Both go through `useImageFallback`.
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
- Bundled students only illustrate the landing and welcome screens. Each one's
  face photo (`faceImage` in `data/profiles.ts`) must plausibly be them and be
  used by nobody else.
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
- Before committing: `npm run lint`, `npm run build` and `npm run test`.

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

## What is still local, and known issues

- **A Duo's moments list is kept on this device until Phase 16.** Everything
  the other person says or does comes from the server, and so do the rooms
  (Phases 12 to 15). Moments are the server's (one per source) but the list on
  the Duo home is kept here until Phase 16 brings the timeline.
- **The confessions wall is on this device.** The campus posts are bundled;
  what you post, love or report is kept in this browser
  (`campus_crush_confessions_v1`), and "log out and clear this device" clears it.
  A report hides a post for you only. Posts that tag an @handle or carry an
  email address or phone number are held back.
- **Media is demo media.** Tracks are synthesised with Web Audio and a
  "screening" is a canvas animation with a quiet synth score — there is no
  streaming, no external account and nothing licensed. The room says so.
- **Paid plans can't be bought yet.** Everyone is on Free unless an operator
  grants a plan; the plan screens say payments open soon.
- **Splash never shows.** Before onboarding, `/` is the landing page. After
  it, the `index` (Campus) route outranks the `/` Splash route, so `/` shows
  Campus directly. To show the splash, delete the `index` route in
  `app/AppScreens.tsx`.
- Theme (dark mode), incognito, read receipts and the notification toggles are
  stored but not applied yet (muting a Duo does hide its badge).
- Past matches only contain Duos you unmatched; a Duo never goes "inactive" on
  its own yet.
- **Red flags are collected, not used.** They're kept on the server, encrypted
  and private, for future preference features; nothing reads them yet.
- **The "What they're looking for" filter is still there.** It's the viewer's
  own opt-in narrowing (applied by the server); a student's intent never hides
  them by default. Whether it stays is an open product decision (MW-033).
