# Campus Crush

A mobile-only dating prototype for college students: verified college email or
Google sign-up, a human check, a guided onboarding, then **Discover → Match →
Duo**, plus a campus **Confessions** wall where people post by username. A Duo
is the private space two matched students share: rooms to spend time in
together (music, a film, games, questions, planning a first hangout, campus
things), a conversation, and the moments they collect along the way.

It is a frontend-only prototype. Everything runs in the browser: data is bundled
mock data, state lives in `localStorage`, and sign-up verification (OTP, Google,
liveness) is simulated behind service interfaces that real providers can replace.

## Run locally

Requires Node.js 20.19+ (or 22.12+) and npm.

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). No environment
variables, accounts or backend are needed.

Signed-out visitors at `/` get the public landing page: a one-page website
(phones first, but it works at any width) that explains Campus Crush and sends
people to sign up or log in. It's the page a campus poster's link would open.
Once you've finished onboarding, `/` opens straight into Discover instead.

On a desktop browser the app itself renders as a 375×667 phone screen centred
on the page; it is designed for phones (360–430 px wide).

### Trying the flows

- **Sign up with a college email:** any address ending in `@mitsgwl.ac.in`. The
  code screen shows the demo code (`123456`); no email is sent.
- **Continue with Google:** pick an account in the simulated chooser. The first
  "Use another account" attempt fails on purpose to show the error screen.
- **Human check:** allow camera access; the check is simulated and always passes.
- **Your profile:** the first question takes your name and a **@username** — one
  is suggested for you, and handles the bundled students already use (try
  `aarushi`) come back as taken. **College & course** asks for your campus (already
  filled in from your college email), program, year, semester and graduation year
  in one screen, and **Where are you based?** your city (pre-filled) and,
  optionally, where you stay around campus. **What brings you here?** has eight
  intents or your own words; **What's a red flag for you?** takes one to five and
  keeps them private. Every choice question lets you answer in your own words.
  Photos: **Upload** picks real photos from your device (kept in this browser
  only); **Add a demo photo** adds a stock one.
- **Get a match:** the top of **Matches** lists students who already like you;
  liking one back (from their profile there, or when their card comes up in
  Discover) opens the Match Moment → **Start your Duo**. Meher and Arnav answer
  Duo activities a little later, so you can see the waiting and reveal states.
- **Confessions:** the fourth tab. Post something under your username — your
  name never appears — then love, report, or delete your own. Tagging an
  @handle or sharing a phone number or email is held back.
- **Inside a Duo:** open a room from "Explore your Duo". Music and films are
  demo media made in your browser — tracks are synthesised and screenings are
  drawn on a canvas, so nothing is streamed and nothing is licensed. The other
  person joins you in rooms, follows what's playing, reacts, and sometimes
  invites you somewhere.
- **Likes:** the Free plan has 7 likes a week; passing and browsing are free.
  At zero you can keep browsing; Profile → Likes & plan switches plans (no payment).
- **Log out and back in:** Profile → Settings → **Log out** keeps everything
  with your account. **Log in** takes your college email and the code
  (`123456`), no password, and brings back your profile, plan, matches and Duos.
  Accounts live in this browser, so another device starts fresh.
- **Help, Privacy and Community guidelines** are in Settings, on the landing
  page's footer, and linked from the sign-up screens.
- **Start over:** Settings → Developer → **erase all demo data** (everything on
  this device, accounts included), or **reset discovery demo** to keep your
  profile and clear only likes, matches, Duos and filters.

## Scripts

| Command             | What it does                                      |
| ------------------- | ------------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                        |
| `npm run build`     | Type-check, then production build into `dist/`    |
| `npm run preview`   | Serve the production build locally                |
| `npm run typecheck` | Strict TypeScript check only                      |
| `npm run lint`      | ESLint (`npm run lint:fix` applies safe fixes)    |

## Learn the codebase

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the structure, state, service
boundaries, and how to plug in real backend services.
