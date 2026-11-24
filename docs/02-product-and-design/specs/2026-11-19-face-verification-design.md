# Guided face verification — design

Status: built 19 Nov 2026 (not yet committed), from direction **A (Guided)**,
chosen by Abhay from the mockups. Plan:
`docs/03-engineering/plans/2026-11-19-face-verification.md`. Still to prove on a
real phone against the live site: Amazon's step itself, which can't run locally.

## Why

The live check during sign-up works (Amazon Rekognition Face Liveness), but it
doesn't look or feel like part of the app. On a phone the "Start video check"
button falls under the Android navigation bar, and once the page scrolls the
title runs up under the status bar (Abhay's screenshots, 19 Nov). Abhay wants
it to feel like LinkedIn's identity check: guided, calm, professional,
obviously real, and beautiful in the app's own style.

## What the verified mark promises

**That a real, live person signed up.** Decided by Abhay. It doesn't promise
that this person is the one in the profile photos (that would be face
matching, SEC-040, still undecided). The copy must never claim more than this.

## Goals

- The camera part is **full-screen**: nothing scrolls, nothing sits under the
  status bar or the navigation bar, and every button is always reachable.
- A **guided "get ready" step** with the real front camera and real face
  detection, reacting to the student's face before Amazon's check starts.
- **Amazon's check unchanged** in what it does, framed in the app's look.
- **Honest** processing and results: every stage shown is a real stage.
- Works on mid-range Android phones in the APK's WebView, on iPhones as a
  home-screen web app, and in `npm run dev` on a laptop.

## Non-goals

- Replacing or imitating Amazon's oval and colour sequence. They are how the
  check tells a live face from a photo. AWS doesn't allow them to change, and
  copying them would be a fake check.
- Capturing a photo for the student to preview and confirm. There is no photo:
  Amazon reads a short video. A preview step would show something that's never
  used, which is dishonest UI.
- Face matching against profile photos (SEC-040).
- Redesigning the ID-card step or the rest of sign-up.

## Anti-goals (failure even if it "works")

- Claiming identity is verified because a face was detected.
- A fake or simulated camera, detection or progress.
- Two cameras open at once (on phones the second open fails or freezes).
- Spending the student's daily attempts on checks that were bound to fail.
- Flashing colours without a warning first.
- Generic AI-template looks: gradients, glows, glass, icons in tinted tiles,
  messages in cards (DESIGN.md, and the "no cards around messages" rule).

## Constraints

- **Design system** (`frontend/DESIGN.md`): aubergine board, blush paper,
  rani for the student's own action, mor for live and success, marigold for
  what's kept. Shrikhand titles, Anek Latin text, nothing under 12px, rani
  carries aubergine words, AA contrast (`lib/palette.test.ts`). Motion is
  transform and opacity only, springs for interruptible things, a
  `useReducedMotion` path for everything. The 3·2·1 uses the app's **Stamp**.
- **App rules** (`frontend/AGENTS.md`): size screens with `h-app` / `min-h-app`,
  never `vh`; mobile only, no `sm:`/`md:` variants; 16px+ text in fields;
  44px tap targets; services behind `src/services`; the server decides.
- **Backend** is already right and stays as it is: `POST
  /v1/verification/liveness/sessions` (a 3-minute session; each counts
  against a per-account attempt limit), `POST …/sessions/{id}/result`
  (succeeded, failed with a reason, expired, or "still processing"). No audit
  images are kept and the reference image is discarded, so nothing biometric
  is stored. Local development uses the `local_dev` provider.
- **CSP**: `connect-src` already allows `https://*.amazonaws.com` and
  `script-src` has `'wasm-unsafe-eval'`, which the detector needs.

## The flow (what was decided)

Sign-up already has two steps for this, `humanIntro` then `camera`, and the
ID-card step after them. The intro is restyled in place; the camera step
becomes the full-screen guided flow.

### 1. Intro (`humanIntro`, inside the sign-up shell, scrolls if it must)

- Title (Shrikhand): **"Show us you're real"**. My call; the brief's "Verify
  your identity" would promise more than the mark does.
- One line on why: it's what puts the verified mark on your profile, so
  everyone here is a real person.
- An illustration: a cut-paper face in an oval with a rani scan arc, drawn in
  CSS/SVG (never a photo; DESIGN.md "Sample people").
- Three paper notes, slightly crooked: good light, phone upright at eye level,
  and **"Fit the oval. The screen flashes colours for a few seconds."** This is
  the photosensitivity warning, given before anything flashes, because
  Amazon's own start screen (which carried it) is skipped.
- Privacy, accurately: Amazon Rekognition checks a short video for a live
  person; only the result comes back; no images are kept; nothing goes on the
  profile.
- Primary pill **"Start the check"**. The shell's existing back arrow stays;
  there's no "Not now", because sign-up can't continue without the check.
- The pill sits in a footer that always clears the navigation bar
  (`env(safe-area-inset-bottom)`).

### 2. Full-screen guided check (`camera`)

A fixed, full-screen layer (`h-app`, aubergine, its own safe-area padding top
and bottom) above the sign-up shell. A top bar with a close button (back to
the intro, camera released) and the step label: **Step 1 of 2 · Get ready**,
then **Step 2 of 2 · Live check**.

**a. Camera.** Opened only after "Start the check": front camera, about
640×480, no audio. Handled states, each with plain centred words and one
action:
- asking (say to allow the camera when the phone asks);
- denied (the existing `CameraDenied` how-to);
- no camera, or the device can't open one;
- in use by another app (`NotReadableError`): close the other app, try again;
- unsupported browser or insecure context (the existing message).

**b. Live preview.** Full-bleed, mirrored, `object-cover`. Outside the oval
the picture is dimmed (an SVG mask, not a blur). The oval is the same shape
and position as Amazon's, so the student holds the same pose in step 2.

**c. Real face detection.** MediaPipe's face detector through
`@tensorflow-models/face-detection` (TF.js runtime), the same detector and
model Amazon's component uses. The model and the WebAssembly runtime load from
the **same Amazon CDN addresses** Amazon's component uses
(`cdn.liveness.rekognition.amazonaws.com`), so the phone downloads them once
for both steps. It runs about 10–15 times a second on a downscaled frame.
Loaded lazily with the camera step, never on the first page load.

What it measures, every frame:
- number of faces;
- where the face box sits relative to the oval;
- the face's size relative to the oval (distance);
- brightness of the face region, and against the background (backlight);
- movement of the face box over time (stability).

**d. Instructions** (one at a time, most important first), shown on a blush
paper sheet at the bottom and announced with `aria-live`:

| Situation | Words |
|---|---|
| no face | Position your face inside the frame |
| more than one face | Only one person should be visible |
| face off-centre | Center your face (the app's existing spelling) |
| too far | Move a little closer |
| too close | Move slightly away |
| too dark | Find a little more light |
| strong light behind | Turn away from the bright light |
| all good | Perfect. Hold still |

Three small chips on the sheet (One face · Distance · Light) turn solid as
each is met. **Temporal smoothing:** an instruction must hold for about 400ms
before it replaces the one shown, and the size and position thresholds have
hysteresis, so nothing flickers at a boundary.

**e. Frame feedback** reacts only to detection events: the oval is dashed
paper while searching, solid mor when aligned, and a mor ring fills around it
while the student holds still (about 1s). A slow scan line runs only while a
face is aligned. Reduced motion: no scan line, the ring fills without easing.

**f. Countdown.** Aligned and stable for the hold time starts a **3·2·1 in the
app's Stamp**. The Amazon session is requested from the API when the
countdown starts (it lasts 3 minutes, and each one costs an attempt, so it
isn't started until the student is ready). Losing alignment during the
countdown cancels it and returns to guidance; the session stays valid for the
next try within its 3 minutes.

**g. Hand-over to Amazon.** Our camera stream is **stopped and released
before** Amazon's component mounts. Amazon's component runs full-screen in
the same frame with `disableStartScreen` (our get-ready replaces its start
screen), the app's theme (already in `RekognitionCheck.tsx`), and every hint
re-worded in the app's voice through `displayText`. A small "Checked by Amazon
Rekognition" line says who runs the check. In `local_dev`, the existing
`LocalDevCheck` stand-in runs here instead, still labelled as not a real check.

### 3. Processing (plain centred words on the board, no card)

Only real stages, each ticking when it truly completes:
1. **Video sent to Amazon**: Amazon's component reports the analysis finished.
2. **Amazon's verdict**: the result call to the API, which asks Amazon and
   records the answer in the same call.

A third "Saving your result" stage was dropped (my call): the server saves in
the same call that returns the verdict, so a separate tick would be invented.
If the API says the check is still processing, the service already retries
(about 15s), showing "Still checking…" after 4s, then the pending result.

### 4. Results

- **Passed**: a mor seal stamped in, "Check passed", "Amazon saw a real
  person. One more step: your ID card.", and Continue (to the ID-card step).
  Not "You're verified": sign-up already says that after the ID card, and
  saying it twice would claim the account is done when it isn't. (My call.)
- **Not passed**: what went wrong in plain words (from the server's reason or
  Amazon's error state, as `phaseForProviderError` does today), three tips,
  "Try again" (back to get-ready, a new session at the next countdown).
- **Pending**: "Still checking", "Your result isn't back yet", "Check again"
  (asks for the same session's result again, starts no new attempt).
- **Can't continue**: attempts used up today (`rate_limited`), session expired,
  network or server failure, each with its existing wording and the right
  action (retry the result call when the check itself may have passed).

### Lifecycle and safety

- Every exit path stops all camera tracks: close, back, a result, an error,
  the page hidden, and the component unmounting.
- Detection loops and timers stop with the camera; a late frame never updates
  an unmounted screen.
- Nothing from the camera is stored, logged or sent anywhere except Amazon's
  own stream in step 2. Our detector runs only on the device.

## Testing and proof

- **Pure logic** (geometry, the instruction table, smoothing, hysteresis,
  stability, the flow's state machine) as plain functions with unit tests.
- **Components** with a fake camera and a fake detector at the detector's
  interface, for every state in the instruction table and every error.
- **Real detection** is proved in a real browser by feeding Edge's fake camera
  a video made from a **public-domain painting** (no real person's likeness,
  no licence question): zoomed out for "too far", in for "too close", panned
  for "off-centre", darkened for "too dark", and a two-sitter painting for
  "only one person". The footage is generated locally and never committed.
  The final word is a real phone, which Abhay checks.
- **Screenshots** of every state at phone size for Abhay, from the running app
  with the real detector on that footage, plus the error states.
- Existing suites: `tsc -b`, lint, vitest, build, the browser e2e suite
  (verification and journey specs), and `check:bundle` (the lazy chunk loads).

## Left to the builder

- Component and file structure, how the flow's state machine is written.
- Exact thresholds (sizes, brightness, hold time) tuned on a real phone,
  starting from Amazon's own oval fit.
- Whether the shared safe-area fix belongs in `AuthShell` (it would also fix
  the same status-bar overlap on the other sign-up steps). It probably does;
  check what else uses it first.
- Copy details, within the voice above and the "college email" rule.

## Calls I made (Abhay to check)

1. Title "Show us you're real" instead of "Verify your identity".
2. No photo capture or preview step (non-goal above).
3. The photosensitivity warning moves into the intro, since Amazon's start
   screen is skipped.
4. No "Not now" on the intro; the existing back arrow is the way out.
5. The Amazon session starts at the countdown, not when the step opens.
6. Closing the full-screen check returns to the intro and releases the camera.
7. Our detector helps but never decides. If it can't load (offline, the CDN
   blocked) or hasn't seen the student ready after about 12 seconds, a quiet
   "Start anyway" appears. Amazon's check is the judge either way, and
   sign-up never gets stuck on our helper.
8. Our oval is centred where Amazon's usually sits. Amazon places its oval
   per session, after the session starts, so the two can differ slightly;
   Amazon's own check then guides the last bit.
