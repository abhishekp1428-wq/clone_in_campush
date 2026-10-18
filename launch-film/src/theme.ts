// The film's palette: the app's own colours (frontend/src/index.css), pushed
// into a night-time world. Mostly dark; coral is used sparingly.
export const C = {
  void: "#0A0710",
  night: "hsl(276 32% 7%)",
  plum: "hsl(282 30% 18%)",
  plumDeep: "hsl(284 30% 12%)",
  violet: "hsl(268 42% 30%)",
  berry: "hsl(334 42% 30%)",
  coral: "hsl(350 78% 63%)",
  coralSoft: "hsl(350 78% 72%)",
  coralDeep: "hsl(350 66% 50%)",
  blush: "hsl(350 70% 88%)",
  gold: "hsl(38 72% 56%)",
  goldSoft: "hsl(38 80% 72%)",
  warmWhite: "hsl(36 40% 96%)",
  cream: "hsl(36 38% 97%)",
  ink: "hsl(280 22% 13%)",
} as const;

export const FONT_SANS = "'Inter', ui-sans-serif, system-ui, sans-serif";
export const FONT_DISPLAY = "'Fraunces', ui-serif, Georgia, serif";

/** The app's own gradients (index.css), verbatim. */
export const GRADIENT = {
  duo: "linear-gradient(150deg, hsl(282 30% 18%), hsl(334 42% 30%) 70%, hsl(350 55% 42%))",
  rose: "linear-gradient(150deg, hsl(350 80% 66%), hsl(12 76% 64%))",
  roseDeep: "linear-gradient(150deg, hsl(350 66% 50%), hsl(6 72% 46%))",
  ink: "linear-gradient(160deg, hsl(280 22% 13%), hsl(285 28% 20%))",
  roomMusic:
    "radial-gradient(90% 50% at 50% 0%, hsl(350 75% 55% / 0.32), transparent 70%), linear-gradient(172deg, hsl(284 30% 12%), hsl(318 30% 17%) 58%, hsl(345 38% 22%))",
  roomGames:
    "radial-gradient(90% 45% at 100% 0%, hsl(38 80% 58% / 0.2), transparent 70%), linear-gradient(165deg, hsl(282 28% 13%), hsl(300 26% 17%) 55%, hsl(330 30% 20%))",
  roomQuestions:
    "radial-gradient(90% 45% at 50% 0%, hsl(350 70% 45% / 0.35), transparent 70%), linear-gradient(170deg, hsl(282 28% 14%), hsl(300 26% 17%) 55%, hsl(330 30% 20%))",
  roomHangout:
    "radial-gradient(90% 45% at 0% 0%, hsl(30 85% 60% / 0.22), transparent 70%), linear-gradient(165deg, hsl(282 28% 13%), hsl(330 30% 18%) 60%, hsl(18 40% 22%))",
  roomMovie:
    "radial-gradient(80% 40% at 50% 0%, hsl(38 70% 55% / 0.14), transparent 70%), linear-gradient(180deg, hsl(280 24% 7%), hsl(284 22% 11%))",
  /** The app's dark theme background (index.css `.dark`). */
  appDark:
    "radial-gradient(120% 55% at 50% -8%, hsl(334 50% 26% / 0.55), transparent 62%), hsl(280 22% 9%)",
} as const;
