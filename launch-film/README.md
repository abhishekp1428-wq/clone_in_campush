# Campüs Crush — launch film

A 30-second, 9:16 cinematic launch film for **Campüs Crush · for MITS**, rendered frame by frame with [Remotion](https://www.remotion.dev) (React → video) at 1080 × 1920, 60 fps. The phone, every app screen, all typography and the lockup are drawn in code, so text and the "ü" are always crisp and correctly spelled. The score and sound design are synthesised in code and land exactly on the cuts.

## Run

```bash
npm install
npm run score          # synthesise public/audio/score.wav from src/timing.ts
npm run studio         # scrub the film in the browser
npx remotion render CampusCrushLaunch out/campus-crush-launch-9x16.mp4 --gl=angle --concurrency=6 --crf=16
node scripts/deliver.mjs out/campus-crush-launch-9x16.mp4   # 1:1 and 16:9 versions
node scripts/stills.mjs 7.9 13.9 28.9                        # preview frames (out/stills)
```

## Structure

| Path | What it is |
|---|---|
| `src/timing.ts` | Every beat of the film, in seconds (120 BPM grid from 5.7 s). The score reads the same file. |
| `src/Film.tsx` | Orchestrates the eight scenes and the global grain/vignette. |
| `src/scenes/` | Hook (campus, student, lock screen, title) · Discover · Shared context · Inside the app (Match → Duo → rooms → Moments) · Return to campus · Reveal. |
| `src/ui/` | The in-phone screens, redrawn from the app's own components in its dark palette (390 × 844 logical px). |
| `src/phone/Phone.tsx` | The 3D titanium phone (layered thickness, rim light, glass reflections). |
| `src/type/Headline.tsx` | Editorial headline animation (masked word rise, italic coral emphasis). |
| `src/fx/` | Grain, haze, bokeh, beams, particles. |
| `scripts/score.mjs` | Original score + sound design (pads, pulse, drums, arps, bells, impacts, risers, UI sounds). |

## Media (public/media)

| File | Used for | Notes |
|---|---|---|
| `campus.mp4` | 0–1.9 s: MITS campus at night | Live action; replace the stand-in with the generated clip |
| `student.mp4` | 1.9–3.1 s: Shashank with his phone | Live action |
| `friends.mp4` | 24.5–26.7 s: students on campus, camera rising | Live action |
| `kavya.jpg`, `shashank.jpg` | Profile photos inside the app screens | Fictional students (AI portraits); never use real students' photos without consent |

Normalise any new clip before dropping it in (steady frame rate, regular keyframes):

```bash
ffmpeg -i in.mp4 -vf "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30" -c:v libx264 -crf 14 -g 30 -bf 0 -pix_fmt yuv420p -an public/media/campus.mp4
```

## Product accuracy

The film shows only real Campüs Crush concepts: Discover, shared context, Match, Duo, Music Room, Games (This or That), Questions, First Hangout and Shared Moments. It uses the four real tabs (Discover · Matches · Confessions · Profile) and in-app content taken from the app ("Pick a song for each other.", "Sunrise or sunset?", "What's one place on campus you'd show someone first?", "Coffee & conversation", "Midnight Drive — Lumen Park"). It shows no scores, streaks, AI matching, Explore tab or security claims.

Remotion is free for individuals and small teams; larger companies need a company licence (see remotion.dev/license).
