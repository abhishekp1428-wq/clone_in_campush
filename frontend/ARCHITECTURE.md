# Architecture

Campus Crush is a **mobile-only** React + TypeScript app on top of the FastAPI
backend in `../backend` (documented in `../docs/03-engineering/build-phases/`). The server owns
accounts, sessions, college and human verification, the profile and onboarding,
photos, Discover, likes, the like quota, plans, matches, and the Duo's
conversation, activities and games, moments, and rooms (invitations, the music
queue, reactions, the film and shared play/pause/seek): the app shows what it says
and never decides those on the device. A Duo's moments load from the server with
the Duo (`GET /v1/duos/{id}/moments`) and are never read back from the device —
see "What is still local" for what is. Nothing on the
device acts for the other person in a Duo. The one exception to mobile-only is the public
landing page (`src/landing/`), a responsive website shown to signed-out
visitors at `/`.

Stack: React 19, TypeScript (strict), Vite 8, React Router 7, Tailwind CSS 4,
framer-motion 14, lucide-react icons, Radix Toast; Vitest and Testing Library;
Playwright (Edge) for the end-to-end specs in `e2e/`.

## How the app starts

```
index.html → src/main.tsx → app/App.tsx
  <AppProvider>            state/AppProvider.tsx — global state + persistence
    <BrowserRouter>
      <Surface>            in a browser: <LandingPage/> or <WebReading/> only (canRunApp())
        <MobileFrame>      installed on a phone, or `npm run dev`: phone-width shell
          <AppScreens/>    app/AppScreens.tsx (lazy chunk):
            <ScrollToTop/>   resets scroll on each pushed route
            <AppRoutes/>     route table (below)
            <Toaster/>       toast notifications
```

`Surface` (in `app/App.tsx`) decides by `canRunApp()` (`lib/platform.ts`). The app
only runs installed on a phone: the iOS or Android app (`isNativeApp`, Capacitor) or the web
app on a home screen (`isInstalledWebApp`). A computer doesn't count even with the
web app installed. In a browser, a visitor gets the website: `/` is the landing
page, `/help`, `/privacy`, `/terms`, `/refunds`, `/guidelines` and `/contact` are
ordinary web pages (`WebReading`, no phone frame), and every other path redirects to `/#get`, which opens the install
sheet (`landing/components/GetApp.tsx`). `/admin` is unaffected.
`import.meta.env.DEV` opens the gate for developers and is false in every production
build, so that door doesn't exist on a deployed site. It decides what the interface
offers and isn't a security boundary: the API can't tell the two apart.

The website, the reading pages and the app are chunks of their own, so a visitor
never downloads the app at all. `lib/installPrompt.ts` is imported from `main.tsx`
because Chrome's one install event fires before the landing chunk arrives.

Libraries only the app uses (Radix toasts, canvas-confetti) are split into an
`app-vendor` chunk in `vite.config.ts`, so they stay off the landing page too.

**The installed app's first download is small, and held to a budget.** The Android
app loads the live site, so every byte of JavaScript at start-up comes down a
phone's mobile data before anything shows. What it fetches at first open is the
entry chunk, what that imports statically, and the two chunks `App.tsx` starts at
launch (`InstalledApp`, `AppScreens`) with theirs. Keep it that way:

- Only Discover, Matches, Chats, Splash and NotFound are imported statically by
  `AppScreens.tsx`; every other screen is `lazyScreen(() => import(…))`
  (`app/lazyScreen.tsx`: a `lazy` that fetches again after a failure, so the error
  screen's Try again can work once the signal is back). The screen the address opens
  (Campus, at `/`) starts arriving with the app's code rather than after the session
  is known, and so do the Duo's six on a `/duo/…` address, but only on a phone whose
  last session was a finished student's (`finishedStudentHere`): a first visit goes
  to sign-up, where they would compete with the face check for the connection. A
  signed-in student's app fetches the Duo's six one by one when it is idle, so the
  first tap into a Duo isn't slower; a signed-out visitor's fetches none of them.
- Libraries and data only some screens need load on demand: hls.js with the first
  stream (`services/audio/HlsAudio.ts`), and each question deck with the game that
  deals from it (see "Duos", `data/decks.ts`).
- A phone still running the build from before a deploy asks for files the deploy
  removed. Vite says so with `vite:preloadError`, but it says the same for any
  file that fails to arrive, including the ones the app fetches in the background
  (the Duo's screens, a deck, hls.js) on a bad connection, and a reload then would
  wipe what the student is doing. `main.tsx` hands the event to
  `lib/reloadForNewBuild.ts`, which fetches the front page (never from the
  browser's memory) and reloads the app only when its entry script isn't the one
  running: once, never in a loop, and not offline. Otherwise the failed screen's
  own Try again (or the deck's) is the way on.
- `npm run check:bundle` (CI runs it after the build) fails when the first open
  passes its budget (`FIRST_OPEN_BUDGET_KB` in `scripts/check-bundle.mjs`, gzip,
  measured from the build's own import graph) and names the biggest chunk in it.
  It then loads every lazy chunk in a browser. A change that raises the first open
  has to raise the number on purpose.

## Mobile-only shell

The product is designed for 360–430 px phones only. `MobileFrame` (styles in
`src/index.css`, `.mobile-frame`) keeps it that way everywhere:

- **Phones (≤ 430 px):** the frame is just the page; the window scrolls.
- **Wider screens:** the same mobile UI renders as a phone screen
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
- **Chats** — every conversation in one place, opening straight into the
  messages. Matches keeps the people who have matched but not spoken yet.
- **Profile** — you: profile, edit, preferences, likes & plan, settings.

A **Duo** is the private space two matched students share, entered from a match
(never a tab): a home (the person, Your move, Play, Hang out, Talk, Kept), a
Games screen with every game, the conversation and the moments you've kept. A like on someone who already likes you makes the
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
| `/chats`                      | Every conversation            | finished onboarding |
| `/duo/:duoId`                 | Duo home                      | finished onboarding |
| `/duo/:duoId/chat`            | Conversation in the Duo       | finished onboarding |
| `/duo/:duoId/room/:room`      | A Duo room (`games` is the Games screen) | finished onboarding |
| `/duo/:duoId/play/:activity`  | A Duo activity (a game opens on its cover) | finished onboarding |
| `/duo/:duoId/moments`         | Shared moments                | finished onboarding |
| `/profile`, `/edit-profile`, `/settings`, `/preferences`, `/plan` | Profile area | finished onboarding |
| `/help`, `/privacy`, `/terms`, `/refunds`, `/guidelines`, `/contact` | Help & FAQs, Privacy, Terms of use, Cancellation and refunds, Community guidelines, Contact us (`DocumentPage`) | public |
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
    signup/     Sign-up steps (email, OTP, Google, human check, college ID)
    onboarding/ Question steps, profile preview, plan screen, transitions
    discovery/  Card stack (SwipeCard + ProfileCardFace variants), action bar, likes-you
                rail (shown on Matches), profile view + gallery, filters, likes sheet,
                Match Moment, intro
    campus/    Post card, story viewer, the New post composer, actions sheet, invite banner
    duo/        Duo header, settings sheet; home/ holds the Duo home's parts (Masthead,
                YourMove, PlaySection, HangOut, TalkSection, KeptStubs, the first-Duo
                welcome), games/ the Games screen (GamesIndex, GameRow, TonightPage,
                ChitBowl), GameCover, GameShell, boards/ and marks/ (each game drawn
                mid-play), rooms/ a screen per room (music/ and movie/ hold their players
                and art), moments/ the moment cards and detail, activities/ one screen per
                activity, their shared parts (gameParts) and hooks (useRun, useTurnMove)
    safety/     Report and block flows
    plan/       Plan card (onboarding + Plan page)
  services/     Service interfaces, their HTTP implementations (api/ is the typed client) and
                the local ones still in use for Duos and Duo media (see below)
  state/        AppProvider/useApp, social.ts and duo/ (pure Duo transitions), persistence
  types/        Domain types (single source of truth)
  data/         Bundled students (landing and welcome illustrations only), Duo activity
                content, the simulated partner's scripts
  config/       Product configuration (campus, onboarding, discovery filters, plans, activities)
  hooks/        useDiscoverDeck, useViewedCard, useLikesReceived (the server's Discover),
                useTimeouts, useImageFallback, useCustomOptions, useOverlayParam,
                useBackNavigation, useSimulatedLoad (the Duo home only)
  lib/          Pure helpers: shared-context wording, card layouts, Duo views and room
                recommendations, activity rules, games/ (each game's pure rules), media
                lookups, custom answers, username
                rules, intents (ids ↔ words, old answers migrated), the place line
                ("MITS Gwalior · Hostel"), like-quota wording, dates, parsers,
                motion presets, idle scheduling; image.ts prepares uploaded photos
  landing/      The public landing page (see "The landing page"): sections/ one file per
                beat of the page, components/ its own primitives (Headline, CtaLink…),
                data.ts its navigation, tokens.ts its type scale, spacing and motion
```

Dependencies flow one way: `pages → components → state/services → data/config/lib → types`.
Services never import UI.

## State

`state/AppProvider.tsx` holds the global state and exposes it through `useApp()`.
Most of it is a view of the server:

- **The session.** On startup the provider asks `authService.currentSession()`
  (the server's HttpOnly cookie). A 401 from any request signs the app out
  (`onUnauthorized` in `services/api`). When the last session on
  this phone was a finished student's (`finishedStudentHere`, a hint kept in storage
  and removed at sign-out) the profile is asked for in the same breath, since one
  cookie covers both, and is used when the session turns out to be a student with a
  finished profile (otherwise it is read again as before, or simply dropped): the app
  opens one wait sooner, and there is no bootstrap endpoint. A first visit, a sign-up
  under way or a student who logged out would only be told 401, 403 or 404 (each
  printed to the browser's console), so those wait for the session.
- **The student's own data:** the profile (`profileService`, refreshed every 20
  minutes so its signed photo URLs stay fresh), Discover's "Show me" and filters
  (`discoveryService`), the like quota and plan (`likesService.quota()`, asked
  again when the period ends and every 15 s after a failure) and the matches
  (`likesService.matches(onPage)`, every page, each handed over as it arrives so the
  first is on screen while the rest are read), which are the student's Duos.
- **Which Duos exist, and each one's seen and mute state, are the server's.** A
  Duo's id is its match's id. `refreshMatches` keeps the device's Duos in step
  (`withServerDuo`: adds missing ones, renames any saved under the old
  `duo-<profileId>` id, takes mute from the server, only moves seen times
  forward) and ends those the server no longer has open, but only after the last
  page (a Duo on a later page isn't missing). Opening a Duo asks the
  server about it (`syncDuo`: `duoService.get`); a 410 ends it here. "Seen" is
  sent a few seconds after the first look (`duoService.markSeen`); mute is saved
  on the server and the switch moves back if that fails.
- **Notifications are the server's** (`notificationService`, `useNotifications`): the
  screen starts from the last list the student saw this session and swaps the fresh
  one in behind it, so only a first visit shows a loader and a failed refresh leaves
  the list as it was. That list is kept in memory only, per student, and dropped on
  sign-out.
- **The conversation is the server's** (`chatService`, Phase 13): `DuoChat`
  loads it (`openConversation`) and marks it read (`readConversation`); sends
  are optimistic ("sending" → "sent"/"failed", "tap to retry" resends the same
  client id); `message:new`, `message:reaction`, `message:read`,
  `message:removed` and `typing` arrive over the live connection. Matches and
  the Duo home read each Duo's `conversation` summary (last message, unread).
  Messages are never saved on the device. An edit isn't optimistic: the edit
  stays open with its words until the server takes them, since on Free it can
  refuse them (contact details, or `message_edit_closed`: a Free message can be
  changed only until it's seen: read where both members have read receipts on,
  delivered (the second tick) where not, so a read the receipts hide never shows).
  The message actions sheet leaves Edit out once that rule has closed it
  (`lib/messageReceipt.ts`, `editOpen`), so nobody types new words for nothing.
- **Activities are the server's** (`activityService`, Phase 14): the Duo loads
  its runs when it opens (`loadActivities`; the shared moments are asked for in
  the same breath and put in after the runs, since a moment is worded from its
  run), each screen starts or resumes its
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
- **The social state, still on this device** (per student): room visits, when
  the Duo's moments were last seen, the subtitles choice and a few one-time
  flags. The moments themselves are the server's (`parseDuo` never reads them
  back). Duos saved by a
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

There are no passwords: owning the inbox is the credential, proven with a
one-time code the server emails (`otpService`), or a Google ID token for
campuses on Google Workspace (the button shows only when the server enables it).
Campus Crush is open to one campus at a time, so only an address on a registered
campus domain can ask for a code; the server refuses the rest on the first
screen and its message names the domain to use.

- **Sign-up:** email → code → the server records the campus the address
  proves → the live check (`livenessService`: three random moves the server
  picks, caught as photos by MediaPipe's face model on the phone and judged
  by the same model on the server, which deletes them; the server's local
  stand-in in development) → onboarding.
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
  one screen. The college arrives already filled in from the campus email
  address the student joined with; the semesters offered are only the ones the chosen year covers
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
- **Likes** (`likesService.like`) spend one of the plan's likes on the server
  (Free: 7 to start, which don't refill; Crush: 15 a week; Crush+: 60 across 30
  days, 15 a week — the server's `plans` table decides, `config/plans.ts`
  mirrors it), which also
  detects a mutual like and makes the match. The app shows the count it gets
  back and never decides whether a like is allowed. At zero, Like explains when
  likes refill, and browsing continues. Passing, viewing and Duos never spend a
  like. Plans are bought through Razorpay (`paymentService`).
- **Set me up** is one pick a period, chosen on the server
  (`backend/app/modules/discovery/pick.py`, behind `GET` and `POST
  /v1/discovery/pick`; the app reads it with `discoveryService.pickState` and
  makes it with `discoveryService.makePick`). The state comes back as ready,
  used (a pick is there), incomplete (with what is missing) or none. A pick is stored for
  its period, so a retry or a second opening returns the same person. The
  `SetMeUp` sheet (`components/discovery/SetMeUp.tsx`, opened from Discover's
  header, or from the empty state when filters hide everyone, since the pick
  ignores filters) plays the reveal and shows the card; Like goes through
  `likesService.like` with `source: "pick"`. The server treats any like of the
  current pick, from the sheet or the deck, as the pick's like: free on Free, a
  swap on paid plans. `source: "pick"` only adds that it must be the pick, so a
  pick that changed while the sheet was open comes back `not_your_pick` and the
  sheet reads the state again. "Your next pick is ready …" is worded from the
  server's `nextAt`, in India time.
- Each card has a fixed layout (`cardVariantFor` in `lib/discovery.ts`: photo-,
  prompt-, shared-context- or gallery-led).
- The card stack fills the height between the header and the action bar;
  container queries on `.swipe-deck` trim secondary lines on short screens.

## Duos: rooms, activities and moments

A Duo opens for a match the server made, under the match's id; who is in it,
whether it's still open, each person's seen, mute and After dark state, the
conversation, the activities and the rooms are the server's.

A `Duo` (`types/duo.ts`) holds everything two people have together: the
conversation, activity runs, how often each game has been played and how the
last one went (`games`), shared moments, a suggested conversation starter, an optional saved plan, the music
queue and screening state, invitations, both After dark switches and which rooms
have been visited. Duo views
(attention badges, Matches sections, what to resume, presence lines) are derived
in `lib/duo.ts`; nothing is duplicated in storage.

**The home** (`pages/duo/DuoHome.tsx`, parts in `components/duo/home/`) reads
top to bottom: the `Masthead` (their name, "and you, since…", the two photos
stapled, presence, what you share); `YourMove`, only when something waits
(`yourMoves` in `lib/duo.ts`: an invitation, then games they've moved in or that
are ready to reveal, then your own under way, three at most); `PlaySection`,
tonight's game with a plain reason (`tonightsGame` in `lib/duoRecommendations.ts`,
never an After dark game) and a rail of a few more; `HangOut` (Music, Movie, and
Plan a hangout, closed until `hangoutOpen`: an app-side pacing hint, not a rule
the server enforces); `TalkSection` (the latest message, tonight's question, a
campus memory); and `KeptStubs`.

**Rooms** (`config/rooms.ts`) are still where the server files each activity
(Music, Movie, Games, Questions, First Hangout, Campus, Shared Moments). Each
room is a screen opened through `pages/duo/DuoRoom.tsx`; the Games room is the
Games screen (`GamesIndex`). The Questions and Campus rooms keep their screens
for old links, but their activities now sit in Talk and in Games.

**The Games screen** (`components/duo/games/`): a presence line, your turns,
tonight's page (`TonightPage`), then each group of `config/games.ts` as rows
(`GameRow`), and the chit bowl (`ChitBowl`) for when you can't pick.
`gameCatalogue` (`lib/games/catalogue.ts`) builds the groups: only available
games, a group with nothing in it isn't shown (the parked Desk games group is
empty), the After dark group only while it's on for both, and with the other
person around, the games you can play live first. Every game is drawn as it
looks mid-play (`GAME_MARKS` in `games/marks/`), and the drawing lifts from its
row into the game's cover (`useLift`, `components/motion/LiftFrom.tsx`).

Duo state transitions live in `state/duo/`: `model.ts` (the Duo itself,
moments), `activities.ts` (server runs merged in, and what a finished run
leaves: its moment's words, a starter, a song swap's queue, the chosen film),
and `rooms.ts` (the server's rooms merged in: invitations, the queue, reactions
and the moments they keep, shared playback, the viewer's own command shown at
once, room visits and subtitles).

Activities follow one framework:

- Metadata in `config/activities.ts`; content in `data/duoActivities.json` (sizes,
  limits and the small decks the whole app uses; `data/duoActivities.ts` gives
  it types: a card's theme, tone, act and flags are typed as the file has them and
  not checked at start, as no screen reads them yet) and the four big question
  decks, one file each in `data/decks/` (This or That, Would You Rather, Who's
  More Likely, Never Have I Ever). Joined, they are the one package the server reads too: its copy,
  `backend/app/modules/activities/content.json`, must say the same (a backend
  test checks). The server checks the question cards as it loads the package
  (`content.py`: each game's fields, a This or That or Would You Rather `theme`,
  a Who's More Likely `tone`, a Never Have I Ever `act`, the `tiebreak`, `rare`
  and `plannable` flags, length limits, ids unique in the whole file) and won't
  start on a bad one. `lib/activities.ts` words results, moments and starters.
- **The question decks are not in the app's first download.** `data/decks.ts`
  fetches a deck (`loadDeck(kind)`, a dynamic import that remembers its result and
  forgets a failure, so Try again fetches again) the first time something needs its
  words; `loadedDeck(kind)` is the synchronous lookup for code that has waited.
  State keeps question ids and never a deck. A game's screen waits for its deck
  where it's opened (`DuoActivity`, `CampusGame`, through `useDeck`, which starts
  the fetch while the cover is read): the game's own layout says "Opening the
  game…", and offline it says so in plain text with Try again. What a finished
  game says (its Kept moment, its starter) is worded in state from the deck.
  `loadActivities` merges the Duo's runs at once, without waiting for decks that
  may be slow, and merges them again when the decks they need arrive, which words
  their moments; `momentText` and `starterFor` say nothing rather than word from a
  missing card. A live finish waits for its deck in `applyRun`, and if the deck can't
  be fetched the finish isn't taken at all, so the next time the Duo is read
  (opening it, a reconnect) it is seen finishing, with its moment and its opener.
  A new deck-backed game adds its file and its kind in `data/decks.ts`, and its
  screen gets its deck the same way.
- Content that would give answers away (the Petals and Rough Sketch words) and
  After dark's cards live only on the server, in
  `backend/app/modules/activities/private_content.json`; the app sees one only
  inside a run's view, when the rules allow.
- The server deals the questions, words, letters, pages and seeds (with
  `secrets`, stored once in the run), checks every answer and move, and decides
  turns, reveals, results and moments. The question games (This or That, Would
  You Rather, Who's More Likely, Never Have I Ever, both After dark packs, Guess
  Me, Quiz Battle, Our Questions and Campus Memories) deal least recently played
  first: questions the Duo hasn't had, in a random order, then the ones it had
  longest ago, ties in a random order (`fresh_order` in `rules/common.py`, from
  the Duo's earlier runs; an ended one wasn't played, except a Quiz Battle's).
  Guess Me draws each run's wrong options and where the answer sits, and a Movie
  Pick each round's films. What a Free student types in a game (Our Questions,
  Campus Memories, Truth or Dare, a Rough Sketch guess, a Name Place Animal
  Thing sheet) is refused with chat's `contact_details_refused` if the other
  person would read contact details in it, read together with what they already
  wrote in that run (an app's name is a fair Thing). A
  sheet refused after its time is up can still be changed and handed in again
  (`refused` from `useRun`), until the server's grace runs out. The rules are
  a package,
  `backend/app/modules/activities/rules/`, behind the entry points `service.py`
  calls (`clean_answer`, `view`, `complete`, `round_keys`, `keeps_moment`):
  `common.py` (shared names and refusals), `classic.py` (the first activities'
  content and answer checks), `sealed.py` (when a run is ready, done or waiting,
  and whether it keeps a moment), `turns.py` (the turn engine the board games
  share), one module per game (`npat.py`, `cricket.py`, `ttt.py`, `dots.py`,
  `petals.py`, `sketch.py`, `truth.py`, `swim.py`, `this_or_that.py`,
  `after_dark_packs.py`), `views.py` (the only place a run becomes a DTO) and
  `outcome.py` (what a finished run settled on). One run type per activity in
  `types/duo.ts`, as the viewer may see it, with statuses
  `inProgress → waitingForPartner → readyToReveal → completed` computed by the
  server for the viewer.
- **Games played and the last result** come from the Duo's `games`
  (`{kind: {played, last}}`, `activities/summary.py`), because the app loads only
  the latest 100 runs. A run ended early (End game in the `GameShell` menu, or
  the 14-day idle sweep) completes with `outcome.ended`, keeps no moment and
  doesn't count. There's no win/loss record anywhere.
- A screen per activity in `components/duo/activities/`, registered by one line
  in `LOADERS` in `pages/duo/DuoActivity.tsx` (lazy, and warmed while its cover
  is read). A game opens on its `GameCover` (rules, games played, last result,
  Play and Invite), unless it's under way or finished unseen. Screens start or
  resume their run with `useRun`; the turn games make moves with `useTurnMove`;
  new games play on `GameShell` (×, name, presence, ⋯ End game) with boards
  from `components/duo/games/boards/`, and share `TurnLine`, `GameFinish` and
  `Problem` from `activities/gameParts.tsx`. Would You Rather and Guess Me, two of
  the first games, still play in `ActivityShell`. Each game's
  pure rules are in `src/lib/games/`, tested, so the screens can draw and
  predict; the server's are the authority.
- **This or That is played as one hand.** Its runs carry `"v": 2` (`hand` in the
  DTO): ten cards answered in one go (from that fresh order, the first card of each
  of nine themes, then a `tiebreak` card last: `deal` in `this_or_that.py`), and nothing revealed to either member until
  both have answered every card, then all of it at once, with no `activity:revealed`
  a question on the way. Until then each sees only how many the other has answered
  (`partnerProgress`; `activity:answered` names no card). One pick a hand may carry a
  flag ("I'll defend this"), sealed with it. The app sends picks one at a time behind
  the cards. A run from before this (no `v`) still reveals a question at a time on the
  server. Campus This or That has its own five rounds (`campusRounds` in the content)
  and never draws a tiebreak card.
- A finished run's `SharedMoment` is the server's (one per run); it may also
  leave a `ConversationStarter` that the chat offers (never sends).

**Live games.** A game is live when both are in it: `room:enter` names the game
and `presence:update` carries it, so a screen knows "Kavya is here". Moves are
ordinary answers, and the other person's arrive as `activity:*` events. Swim
Team, the one live-only game, runs in lockstep over the live connection: each
phone sends `game:ready`; once both are ready (within 30 s, kept in Valkey by
`backend/app/modules/realtime/swim.py`) the server sends both `game:start` with a
seed and a start time three seconds ahead; each phone sends `game:input` only when its
steer changes, and the server relays it to the other phone, stamped with its
time and stored nowhere (it has its own budget, 8 a second). Both phones run the
same deterministic simulation (`lib/games/swim.ts`, rolling back for a late
input). `game:leave` ends it for both (`game:ended`); a silent phone pauses the
swim after 5 s and ends it after 20 s. The result is an ordinary answer.

**After dark.** Each member has their own switch (`PUT /v1/duos/{id}/after-dark`,
from Duo settings); the Duo carries `afterDark: {mine, theirs}`. The shelf is on
only while both are (`afterDarkOn` in `lib/duo.ts`); the other person's switch is
only a quiet line in settings (`afterDarkLine`). While either is off, the server
leaves every After dark run, answer, moment, invitation, count and event out for
both and refuses writes with `after_dark_off` (409); nothing is deleted
(`backend/app/modules/duos/after_dark.py`). A switch changing sends
`duo:after-dark`, and the app reads the Duo again. A direct link to an After dark
game while it's off says "After dark is off in this Duo." (`AfterDarkOff`).

**To add an activity:** add its kind to `ActivityKind` (app and server, with its
`MomentKind`), its content to the JSON package (then copy it to the server) or,
if it gives answers away, to `private_content.json`, its rules as a module in
`rules/` wired into the entry points, its DTO to `schemas.py` and `toRun`, an
entry in `config/activities.ts` (with its room, also in the server's
`ACTIVITY_ROOM`) and, for a game, its group in `config/games.ts`, its drawing in
`GAME_MARKS` and its tilt in `GAME_TILT`, and its screen in `LOADERS`. An After
dark game also joins `AFTER_DARK_KINDS`.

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
`docs/03-engineering/build-phases/phase-12/EVENTS.md`): it reconnects with backoff, pings every
25 s, reports visibility, and re-joins the open Duo and room after every
reconnect. A deploy closes every phone's connection in the same moment (1001, 1012,
or 1006 as the proxy goes), so after one of those on a phone that is online the
first retry waits a random 1 to 20 s (`SERVER_CLOSE_RETRY_MS`) rather than all of
them coming back in the same second; a phone that was offline, a connection the
app itself gave up on, and a phone that has just switched networks (Wi-Fi to mobile
data: `navigator.connection` changed kind within 10 s, which also checks or
reconnects the socket at once) keep the usual second, and bringing the app to the
front connects at once. `AppProvider` keeps each Duo's presence from `presence:update`
(`presenceOf`; "Reconnecting…" while the socket is down), re-reads the matches
on `match:new` and after a reconnect, ends a Duo on `duo:ended`, and signs out on
`session:revoked`. After a reconnect it reads again only the Duo on screen (its
chat, runs and rooms: `realtime.isJoined`); every other Duo is read when it is
opened, which always reads it. `DuoLayout` joins the Duo's live room while it's open.

**Shared moments** are only recorded for things that actually happened together
(a reveal, a game played to the end, both loving the same song, a film chosen,
a plan agreed) — never for opening a screen or a game ended early, and This or
That and Would You Rather keep one only when something matched or it was the
first. Each carries
its room, kind, title, detail and the run it came from, and Kept on the home
(`KeptStubs`) reads them straight off the Duo.

All storage access goes through `services/storage.ts`, which tolerates
unavailable or full storage.

## The landing page

`src/landing/` is the public website a signed-out visitor sees at `/`, for
example after following a link from a campus poster. It is one page with
in-page anchors (Why it's different · Duo · Safety · Plans, `NAV_LINKS` in
`landing/data.ts`). There's no sign-in on the website: every button (Get the app)
opens the install sheet (`GetApp`), because the app only runs installed (see
"How the app starts"). The footer links to Help, Privacy, Terms of use,
Cancellation and refunds, Community guidelines and Contact us.

- **It's a website, not the app.** It renders outside `MobileFrame`, the window
  scrolls, and responsive `sm:`/`md:`/`lg:` variants are expected here (phones
  first). `useLandingDocument` lets visitors pinch-zoom and turns on smooth
  anchor scrolling (not under reduced motion), then gives the app its own
  viewport back when they move into it.
- **It describes the real product.** Sample people may show how it works, but
  only as labelled cut-paper drawings (`PaperPortrait`, `SampleTag`), never as
  photos, testimonials or real students (PRODUCT.md and DESIGN.md, "Sample
  people"). No mock-up screens. The Duo section ("What you can do in a Duo",
  `sections/Rooms.tsx`) draws a Duo home's real sections and lists every game
  straight from `config/games.ts` with the app's own marks; After dark is named
  only as a shelf with its rule, never game by game.
- **Honest copy.** No stats, testimonials, partner logos or "AI matching",
  and no scores, streaks or leaderboards. Plans are read from `config/plans.ts`,
  and only likes are counted.
- **Its own look.** Type scale, spacing, easing and springs live in
  `landing/tokens.ts`. Headlines mark their italic accent with `*asterisks*`
  (`Headline`). There's no Three.js or smooth-scroll library: they cost a phone
  on campus data more than they add. 
- **Nothing animates where nobody can see it.** The closing section's light
  pauses off screen, and each section plays its entrance once.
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
| `realtime`           | `RealtimeClient`         | The live connection (`/v1/realtime`): presence, `match:new`, `duo:ended`, `session:revoked`, Swim Team's `game:*` |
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
- **Custom answers.** Every choice question in onboarding (program through the
  second prompt) and in Edit profile ends with "Add your own" (`AddOwn`), so a
  student can answer in their own words. Typed answers are tidied and matched
  case-insensitively against the list first (typing "coffee" picks "Coffee");
  anything new is stored as a plain string like any other answer, and written
  prompts get the built-in prompts' trailing "…" (`lib/customAnswers.ts`,
  `hooks/useCustomOptions.ts`). Custom answers show on the profile but only
  count as shared context when someone else wrote exactly the same thing.
- **No contact details on a profile**, on any plan: the whole campus reads it.
  The server checks every field another student sees (name, username, city,
  campus location, the intention in their own words, the four lists, prompts and
  bio), new words only, and answers `profile_invalid` with the reason per field.
  The fields are read one by one and then as one text, so half a number in the
  bio and half in a prompt is refused, on the changed field that completes it
  (small numbers like `5'11` or `Hostel 4` never add up across fields).
  Onboarding goes back to the question, and both it and Edit profile say the
  reason under that field (`FieldProblem`) until the answer changes.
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
- **A photo drawn under about 160 px is drawn from its thumbnail** (320 px on the
  longest side, a fraction of the bytes), and `loading="lazy"` where it sits in a
  list. `DiscoveryProfile` and `UserProfile` keep both addresses, `photos` and
  `thumbnails`, in the same order: the Chats and Matches rows, Likes You tiles, the
  Settings avatar, the Match Moment and everyone in a Duo (`DuoParticipant.photo` is
  the thumbnail, as a Duo never draws a person larger) use `thumbnails`; a swipe
  card, the gallery, the Profile hero and the "new match" card on Matches use
  `photos`. The Match Moment and the Duo it opens into draw the same image, so the
  photos that fly into the Duo's header are already there. Campus people and the
  blocked list arrive from the server as thumbnails already.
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
- Fonts are served from `public/fonts`, not Google Fonts: Shrikhand and Anek
  Latin, both under the SIL Open Font License, as woff2 files split into Latin and
  extended Latin, with `@font-face` rules at the top
  of `src/index.css`. The two the first screen sets text in are preloaded at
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

- **What stays on this device** is small: room visits, when the Duo's moments
  were last seen, the subtitles choice and a few one-time flags. Everything the
  other person says or does comes from the server, and so do the rooms and the
  moments (one per source, loaded with the Duo; After dark ones only while both
  have it on).
- **Media is demo media.** Tracks are synthesised with Web Audio and a
  "screening" is a canvas animation with a quiet synth score — there is no
  streaming, no external account and nothing licensed. The room says so.
- **Checkout is gated while the gateway is in test mode.** On a deployed
  server with Razorpay test keys, only the addresses in `PAYMENT_TESTERS` can
  start a payment; everyone else is told payments open soon. Live keys open it
  to everyone (`checkout_open_to` in the backend's config).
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
