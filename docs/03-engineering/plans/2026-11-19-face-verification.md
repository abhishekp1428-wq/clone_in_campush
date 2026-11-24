# Guided face verification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the sign-up "Quick verification" step with a full-screen guided check: a restyled intro, our own get-ready camera with real face detection and a 3·2·1, then Amazon's liveness check, honest processing, and clear results.

**Architecture:** Pure guidance logic (geometry, light, smoothing, stillness) lives in `src/lib/faceGuide.ts` and is unit-tested. A camera hook and a detector loader feed it from the live video. `CameraStep` becomes the flow's state machine and renders full-screen outside `AuthShell`. Amazon's component is unchanged in what it does; it gets `disableStartScreen` and our words.

**Tech Stack:** React 18 + TS strict, Tailwind, framer-motion, vitest + Testing Library, Playwright (Edge), `@aws-amplify/ui-react-liveness` 3.6.9 and the TF.js 4.11.0 packages it already installs.

**Spec:** `docs/02-product-and-design/specs/2026-11-19-face-verification-design.md`

## Global Constraints

- Mobile only: no `sm:`/`md:`/`lg:`; size screens with `h-app`/`min-h-app`, never `vh`/`dvh`/`screen` (frontend/AGENTS.md).
- Nothing under 12px; tap targets at least 44px; rani carries aubergine words; no gradients, glows, glass, tinted pills; state messages are plain centred text, never a card (DESIGN.md).
- Transform and opacity only; every animation has a `useReducedMotion` path.
- The browser never decides who passed; only `livenessService.decide` does.
- No new npm package. The detector is the copy Amazon's component ships, reached by a Vite alias; TF.js is imported at the exact 4.11.0 Amazon pins.
- Model and wasm load from `https://cdn.liveness.rekognition.amazonaws.com/face-detection/...`, the addresses Amazon's component uses.
- Our camera stream is stopped before Amazon's component mounts. Never two cameras.
- Never write "college email".

## Review Focus

1. **The detector never loads** (offline, CDN blocked, old WebView without wasm): the student must still be able to start the check ("Start anyway" straight away, not after 12s). Test in Task 4.
2. **The page is hidden mid-get-ready** (phone locked, app switched): the camera is released, and it comes back on return without a stale "Perfect" showing. Test in Task 3.
3. **The countdown ends before the session request returns** (slow network): a "Getting your check ready…" state, then Amazon's step, never a blank screen or a second session. Test in Task 6.
4. **A session from a cancelled countdown is reused** within its 3 minutes, and a session that already went live is never reused. Test in Task 6.
5. **Face at the oval's edge** wobbling across a threshold: the instruction must not flicker (hysteresis plus the 400ms hold). Test in Task 1.

---

### Task 1: Guidance logic

**Files:**
- Create: `frontend/src/lib/faceGuide.ts`
- Test: `frontend/src/lib/faceGuide.test.ts`

**Interfaces:**
- Produces:
  - `type Box = { x: number; y: number; width: number; height: number }` (pixels)
  - `type Size = { width: number; height: number }`
  - `type Oval = { cx: number; cy: number; width: number; height: number }` (display pixels)
  - `type Issue = "noFace" | "manyFaces" | "offCentre" | "tooFar" | "tooClose" | "tooDark" | "backlit"`
  - `type Instruction = Issue | "ready"`
  - `const INSTRUCTION_TEXT: Record<Instruction, string>` (the spec's table, exact words)
  - `function ovalFor(display: Size): Oval` — width 62% of display width, height = width × 1.32, centre x 50%, centre y 44%
  - `function toDisplay(box: Box, video: Size, display: Size): Box` — `object-cover` crop plus a mirror
  - `function lumaOf(pixels: Uint8ClampedArray, width: number, rect?: Box): number` — mean Rec.601 luma 0–255 of an RGBA buffer, optionally inside `rect`
  - `type Reading = { faces: Box[]; faceLuma: number | null; frameLuma: number }` (faces in display pixels)
  - `type Checks = { oneFace: boolean; distance: boolean; light: boolean }`
  - `function assess(reading: Reading, oval: Oval, wasAligned: boolean): { issue: Issue | null; checks: Checks }`
  - `class GuideTracker { constructor(oval: Oval); update(reading: Reading, now: number): GuideState; reset(): void }`
  - `type GuideState = { shown: Instruction; checks: Checks; hold: number /* 0..1 */; ready: boolean }`
  - Constants: `HOLD_MS = 900`, `SWITCH_MS = 400`

Thresholds (starting values, tuned later on a phone):
- distance = face width ÷ oval width. Aligned when 0.60–1.00; stays aligned until below 0.55 or above 1.05.
- centre: |dx| ÷ oval width ≤ 0.14 and |dy| ÷ oval height ≤ 0.15 to align; ≤ 0.18 / 0.20 to stay.
- light: face luma < 60 is too dark (70 to clear); backlit when frame luma − face luma > 70 and face luma < 110.
- stillness: the face centre moves ≤ 4% of the oval width between readings; any bigger move restarts the hold.
- issue priority: the spec table's order.

- [ ] **Step 1: Write failing tests** — `ovalFor` on 390×844; `toDisplay` mirrors (a box at the video's left lands at the display's right) and handles the cover crop (640×480 video in a 390×844 display); `lumaOf` of an all-white and an all-black buffer and of a rect; `assess` returns each issue for a constructed reading, in priority order; hysteresis: a face at 0.58 of the oval is `tooFar` when not aligned but stays aligned when `wasAligned`; tracker: an instruction changes only after 400ms of the new candidate (first one immediately), `hold` grows to 1 over 900ms of still, aligned readings, a 10% jump resets it, `ready` only at hold 1.
- [ ] **Step 2:** `npx vitest run src/lib/faceGuide.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.

### Task 2: Detector loader and the bundler alias

**Files:**
- Create: `frontend/src/components/signup/liveness/faceDetector.ts`
- Create: `frontend/src/types/amplify-face-detection.d.ts`
- Modify: `frontend/vite.config.ts` (alias), `frontend/vitest.config.ts` (same alias)
- Test: `frontend/src/components/signup/liveness/faceDetector.test.ts`

**Interfaces:**
- Produces: `interface FaceDetector { detect(video: HTMLVideoElement): Promise<Box[]>; dispose(): void }` (boxes in video pixels, not mirrored) and `function loadFaceDetector(): Promise<FaceDetector>`.
- Alias `amplify-face-detection` → `node_modules/@aws-amplify/ui-react-liveness/dist/esm/packages/react-liveness/node_modules/@tensorflow-models/face-detection/dist/face-detection.esm.mjs`. The package's `exports` blocks a deep import; the alias shares the one copy Amazon's chunk already contains.

Load: `setWasmPaths(CDN wasm dir)`, `setBackend("wasm")`, fall back to `"cpu"`, `ready()`, then `createDetector(SupportedModels.MediaPipeFaceDetector, { runtime: "tfjs", detectorModelUrl: CDN model, maxFaces: 3 })`. `setWasmPaths` only throws after a *failed* init, so Amazon's own later call is safe after ours succeeds.

- [ ] **Step 1: Write the test** — the aliased file exists on disk (an Amplify upgrade that moves it fails here with a clear message, not at build time on a deploy).
- [ ] **Step 2:** Implement loader, alias, type declaration.
- [ ] **Step 3:** `npx vitest run src/components/signup/liveness/faceDetector.test.ts` and `npx tsc -b` → PASS.

### Task 3: Camera hook

**Files:**
- Create: `frontend/src/components/signup/liveness/useCamera.ts`
- Test: `frontend/src/components/signup/liveness/useCamera.test.ts`

**Interfaces:**
- Produces: `type CameraStatus = "asking" | "live" | "denied" | "missing" | "busy" | "paused"`, `function cameraProblem(error: unknown): "denied" | "missing" | "busy"`, `function useCamera(): { status: CameraStatus; stream: MediaStream | null; retry: () => void; release: () => void }`.
- Constraints: `{ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }, audio: false }`.
- Mapping: `NotAllowedError`/`SecurityError` → denied; `NotFoundError`/`OverconstrainedError` → missing; `NotReadableError`/`AbortError` and anything else → busy.
- Page hidden → release tracks, status `paused`; visible → ask again. Unmount → release. A stream that arrives after unmount is stopped at once.

- [ ] **Step 1: Write failing tests** — each error name maps; unmount stops every track; `visibilitychange` to hidden stops tracks and sets `paused`, back to visible asks again; a late stream after unmount is stopped.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.

### Task 4: Get-ready screen

**Files:**
- Create: `frontend/src/components/signup/liveness/useFaceGuide.ts`
- Create: `frontend/src/components/signup/liveness/GetReady.tsx`
- Create: `frontend/src/components/ui/StampCountdown.tsx` (the Stamp 3·2·1, moved out of `duo/activities/ActivityShell.tsx`'s `RevealCountdown`, which becomes a re-export use with its old timing)
- Modify: `frontend/src/components/duo/activities/ActivityShell.tsx`
- Test: `frontend/src/components/signup/liveness/GetReady.test.tsx`

**Interfaces:**
- Consumes: Task 1 (`GuideTracker`, `ovalFor`, `toDisplay`, `lumaOf`, `INSTRUCTION_TEXT`), Task 2 (`loadFaceDetector`), Task 3 (`useCamera`).
- Produces:
  - `type GuideStatus = { kind: "loading" } | { kind: "unavailable" } | { kind: "guiding"; state: GuideState }`
  - `function useFaceGuide(video: HTMLVideoElement | null, display: Size | null, enabled: boolean): GuideStatus` — about every 80ms: detect, map to display, sample luma on a 64×48 canvas, `tracker.update`. Stops on unmount or when disabled; disposes the detector.
  - `function StampCountdown(props: { onDone: () => void; stepMs?: number; label: string; className?: string })`
  - `function GetReady(props: { onCountdownStart: () => void; onCountdownCancel: () => void; onCounted: () => void })`

Behaviour: full-bleed mirrored video; SVG mask dims outside the oval; oval dashed paper while searching, solid mor when aligned, mor ring fills with `hold`; scan line only while aligned (none with reduced motion). A blush paper sheet at the bottom (safe-area padded) with the instruction (`aria-live="polite"`) and three chips (One face · Distance · Light). `ready` starts the countdown (700ms a step) and calls `onCountdownStart`; leaving `ready` during it cancels and calls `onCountdownCancel`. "Start anyway" (text button) shows straight away when the detector is `unavailable`, after 12s otherwise; it starts a countdown that guidance doesn't cancel. Camera problems are plain centred text with one action (`CameraDenied` for denied).

- [ ] **Step 1: Write failing tests** with `useFaceGuide` mocked: shows each instruction's words; `ready` starts the countdown and calls `onCountdownStart`; a lost `ready` cancels and calls `onCountdownCancel`; `onCounted` after the countdown; `unavailable` shows "Start anyway" at once; otherwise it appears after 12s (fake timers); denied camera shows "We need your camera for this check."
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS, plus the Duo activity tests still pass.

### Task 5: Amazon's step and the local stand-in

**Files:**
- Modify: `frontend/src/components/signup/liveness/RekognitionCheck.tsx`
- Modify: `frontend/src/components/signup/liveness/LocalDevCheck.tsx`

- `RekognitionCheck`: `disableStartScreen`, and `displayText` in the app's voice for the hints and the cancel label (keys from Amplify's `displayText.mjs`: `hintCenterFaceText`, `hintFaceOffCenterText`, `hintMoveFaceFrontOfCameraText`, `hintTooManyFacesText`, `hintTooCloseText`, `hintTooFarText`, `hintConnectingText`, `hintVerifyingText`, `hintCheckCompleteText`, `hintIlluminationTooBrightText`, `hintIlluminationTooDarkText`, `hintHoldFaceForFreshnessText`, `hintMatchIndicatorText`, `cancelLivenessCheckText`, `recordingIndicatorText`). Update the file's comment: the photosensitivity warning now lives in our intro.
- `LocalDevCheck`: fills the full-screen frame (same oval look as get-ready), keeps "Local development check" and "Finish check".

- [ ] **Step 1:** Implement. **Step 2:** `npx tsc -b` → PASS.

### Task 6: The flow (CameraStep), intro, sign-up wiring

**Files:**
- Modify: `frontend/src/components/signup/CameraStep.tsx`
- Create: `frontend/src/components/signup/liveness/CheckScreen.tsx` (full-screen chrome: `h-app`, aubergine, safe-area top bar with Close and the step label)
- Create: `frontend/src/components/signup/liveness/Outcome.tsx` (processing and every result, plain centred text)
- Modify: `frontend/src/components/signup/HumanIntroStep.tsx`, create `frontend/src/components/signup/liveness/PaperFace.tsx`
- Modify: `frontend/src/pages/auth/SignUpScreen.tsx` (camera step rendered outside `AuthShell`)
- Modify: `frontend/src/components/auth/AuthShell.tsx` (a solid strip under the status bar, so scrolled words never sit under it)
- Test: `frontend/src/components/signup/CameraStep.test.tsx`

**Interfaces:**
- Consumes: Task 4 `GetReady` props, Task 5 components, `livenessService`.
- Produces: `function CameraStep(props: { onDone: () => void; onClose: () => void })`.

Phases: `getReady` → (countdown starts: request a session unless one is held with > 30s left) → `starting` if the countdown ended first → `live` (Amazon or local) → `processing` (stage 1 "Video sent to Amazon" ticked; stage 2 "Amazon's verdict" running; "Still checking…" after 4s) → `passed` ("Check passed", "Amazon saw a real person. One more step: your ID card.", Continue → `onDone`) / `failed` ("Not this time", the reason, three tips, Try again → `getReady`) / `pending` (`liveness_in_progress` after the service's own waiting: "Still checking", "Check again" asks for the same session) / `expired` / `error` / `unsupported` / `denied`. A session that reached `live` is never reused. `already_human_verified` goes straight to `onDone`.

Intro words: title "Show us you're real", the why line, `PaperFace`, three slightly crooked paper notes (good light; phone upright at eye level; "Fit the oval. The screen flashes colours for a few seconds."), the privacy line, pill "Start the check".

- [ ] **Step 1: Rewrite the CameraStep tests** with `GetReady` mocked to buttons that call its props: passes only when the server says so; the session is requested at the countdown, not on open; a cancelled countdown's session is reused, a live one isn't; countdown ending before the session shows "Getting your check ready…" then the check; in-progress then success; failure → Try again → get-ready again; expired; network failure asks for the same decision; `liveness_in_progress` exhausted → pending → Check again; daily limit has no retry; Amazon errors mapped; a crash in Amazon's component stays on this step.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS; whole `npx vitest run` → PASS.

### Task 7: Browser proof and the suites

**Files:**
- Modify: `frontend/e2e/support/auth.ts` (`passHumanCheck`), `frontend/e2e/verification.spec.ts`
- Scratch (not committed): footage generator and a screenshot script

- [ ] **Step 1:** `passHumanCheck`: "Show us you're real" → "Start the check" → "Start anyway" (the fake camera has no face) → "Local development check" → "Finish check" → "Check passed" → Continue → the ID card as before. The refused-camera spec uses the new buttons.
- [ ] **Step 2:** Make the footage: a public-domain painting turned into Y4M clips (centred, far, close, off-centre, dark, two sitters); run Edge with `--use-file-for-fake-video-capture` against the dev app and screenshot every state at 390×844, plus intro, countdown, local check, processing, each result.
- [ ] **Step 3:** `npm run typecheck`, `npm run lint`, `npx vitest run`, `npm run build`, `npm run check:bundle`, `npx playwright test e2e/verification.spec.ts e2e/journey.spec.ts` → all PASS.
