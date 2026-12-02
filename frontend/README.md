# Campus Crush

A mobile-only social and dating app for college students: the email address
their campus issued them (or Google for campuses that use it), a live human
check, a guided onboarding, then **Discover → Match → Duo**, plus **Campus**,
a feed of today's photos from everyone at the college, and **Chats**, every
conversation in one place. A Duo is the private space two matched students share: rooms to
spend time in together (music, a film, games, questions, planning a first
hangout, campus things), a conversation, and the moments they collect along the
way.

This is the React + TypeScript app. The FastAPI backend in [`../backend`](../backend)
owns accounts, verification, profiles, photos, Discover, likes, the like quota,
plans, matches, the Duo's conversation, activities and rooms and the Campus
feed. Duo music and films are a fictional demo catalogue
made in the browser (nothing streamed or licensed), shared through the server.
Production documentation is in [`../docs/README.md`](../docs/README.md) (the map of all documentation).

## Run locally

Requires Node.js 20.19+ (or 22.12+) and npm, and the API running locally
(see [`../backend/README.md`](../backend/README.md): Docker Compose services,
migrations, the photo bucket, then Uvicorn on port 8000).

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually <http://localhost:5173>). The dev server
proxies `/v1` to `http://localhost:8000` (`DEV_API_TARGET` changes it).

In a browser, `/` is the public website: a one-page site (phones first, but it
works at any width) that explains Campus Crush and gets people to install it. There
is no sign-in on the website. **The app only runs installed on a phone**: the Android
app, the iOS app when distributed, or the web app added to a home screen.

`npm run dev` is the exception, for developers: it shows the app as a phone screen
on the page, at `/welcome`, `/signup` and so on. That door doesn't exist in a
production build. To see what a real visitor gets, run `npm run build` then
`npx vite preview`.

### Trying the flows

- **Sign up:** any address ending in `@mitsgwl.ac.in` (the launch campus). The
  server emails a one-time code; locally it's printed in the API's terminal
  (the `email_written` line) and kept in `backend/.mail/`.
- **Human check:** locally the API uses its development stand-in, so the check
  offers "Finish without the camera (local only)" and passes. With a webcam you
  can try the real moves; set `LIVENESS_PROVIDER=face_challenge` in the API's
  `.env` to have the server judge them as it does when deployed.
- **Your profile:** 16 questions, saved on the server as you go (a refresh or
  another device resumes where you stopped). Photos upload to object storage
  and are processed there; you need two.
- **Discover:** people from your campus, ordered by what you share. It's empty
  until others have joined, so sign up a second account to try it locally.
- **Likes:** the Free plan has 5 swaps (likes) a week, 1 message and one go at the rooms; passing and browsing are free.
  The count is the server's. Paid plans can't be bought yet ("payments open
  soon"); an operator can grant one (`python -m app.cli plans grant`).
- **Get a match:** like each other from two accounts; the Match Moment opens →
  **Start your Duo**.
- **Log out and back in:** Profile → Settings → **Log out**. **Log in** takes
  the address you joined with and a code; your profile, likes and matches come back on
  any device. What happened inside a Duo stays on the device it happened on.
- **Help, Privacy and Community guidelines** are in Settings, on the landing
  page's footer, and linked from the sign-up screens.

## Scripts

| Command              | What it does                                              |
| -------------------- | --------------------------------------------------------- |
| `npm run dev`        | Dev server with hot reload                                |
| `npm run build`      | Type-check, then production build into `dist/`            |
| `npm run preview`    | Serve the production build locally                        |
| `npm run typecheck`  | Strict TypeScript check only                              |
| `npm run lint`       | ESLint (`npm run lint:fix` applies safe fixes)            |
| `npm run test`       | Unit and component tests (Vitest)                         |
| `npm run test:e2e`   | Browser tests against the real stack (Playwright, Edge)   |
| `npm run api:types`  | Regenerate `schema.gen.ts` from the backend's OpenAPI     |

### iOS app

The iOS project uses Capacitor and loads the same first-party production site
and API as the Android app. To prepare it and open the native project on a Mac
with Xcode installed:

```bash
CAP_SERVER_URL=https://campuscrush.cc npm run ios:sync
open ios/App/App.xcodeproj
```

In Xcode, select the **App** scheme and an iPhone simulator, then press **Run**.
To install on a physical iPhone, select your Apple development team under
**Signing & Capabilities**. TestFlight and App Store distribution need the
account holder's Apple Developer Program membership and the submission work
described in [IOS_APP_STORE_READINESS.md](./IOS_APP_STORE_READINESS.md).

The website doesn't show an App Store download button until a real listing is
approved. iPhone users can currently use Safari's **Share → Add to Home Screen**.

## Learn the codebase

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the structure, state, service
boundaries and what is still local, and [AGENTS.md](./AGENTS.md) for the
conventions.
