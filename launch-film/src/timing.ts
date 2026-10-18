// Every beat of the film, in seconds. The score (scripts/score.mjs) reads the
// same numbers, so picture and sound hit together. From 5.7 s the cut sits on a
// 120 BPM grid (0.5 s beats, 0.25 s eighths).
export const FPS = 60;
export const DURATION_S = 30;

export const T = {
  // 01 — The hook
  campusIn: 0,
  studentIn: 1.9,
  lockIn: 3.1,
  notif: 3.35,
  titleIn: 4.3,
  // 02 — Discover
  discoverIn: 5.7,
  wake: 6.45,
  chipsIn: 6.95,
  sharedChip: 7.2,
  signal: 7.7,
  discoverHead: 8.0,
  // 03 — Shared context
  sharedIn: 9.2,
  cardB: 9.45,
  threads: 9.8,
  sharedHead1: 10.45,
  sharedHead2: 11.05,
  converge: 11.95,
  // 04 — Match
  matchIn: 12.2,
  matchedText: 12.7,
  commonText: 12.95,
  matchChips: 13.2,
  button: 13.7,
  tap: 14.45,
  // 05 — Duo
  duoIn: 14.95,
  musicIn: 15.95,
  count3: 16.45,
  count2: 16.7,
  count1: 16.95,
  musicReveal: 17.2,
  gamesIn: 17.95,
  gamesChoose: 18.2,
  gCount3: 18.45,
  gCount2: 18.7,
  gCount1: 18.95,
  gamesReveal: 19.2,
  questionsIn: 19.7,
  hangoutIn: 20.45,
  // 06 — Shared moments
  momentsIn: 21.2,
  moment1: 21.45,
  moment2: 21.7,
  moment3: 21.95,
  momentsHead: 22.3,
  // 07 — Back to campus
  pullBack: 23.7,
  particles: 24.2,
  campusBack: 24.7,
  campusHead: 25.2,
  // 08 — Reveal
  black: 26.7,
  point: 27.2,
  mark: 27.45,
  wordmark: 27.7,
  forMits: 28.05,
  launching: 28.35,
  line: 28.7,
  sweep: 28.9,
  fadeOut: 29.45,
  end: 30,
} as const;

export const f = (seconds: number) => Math.round(seconds * FPS);
