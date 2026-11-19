/**
 * What the get-ready camera tells a student before Amazon's check starts.
 *
 * Pure functions over what the face detector saw, so every rule here is tested
 * without a camera. The detector finds faces; this decides what to say about
 * them, one thing at a time, without flickering between two answers.
 *
 * None of it decides whether anyone is real. It only spares a student from
 * spending one of their daily attempts on a check that was bound to fail
 * (wrong distance, two people, a dark room). Amazon's check is the judge.
 */

/** A rectangle in pixels. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** The guide oval on screen, in display pixels. */
export interface Oval {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export type Issue =
  | "noFace"
  | "manyFaces"
  | "offCentre"
  | "tooFar"
  | "tooClose"
  | "tooDark"
  | "backlit";

export type Instruction = Issue | "ready";

/** One at a time, in this order: the first one that applies is the one shown. */
const PRIORITY: readonly Issue[] = [
  "noFace",
  "manyFaces",
  "offCentre",
  "tooFar",
  "tooClose",
  "tooDark",
  "backlit",
];

export const INSTRUCTION_TEXT: Record<Instruction, string> = {
  noFace: "Position your face inside the frame",
  manyFaces: "Only one person should be visible",
  offCentre: "Center your face",
  tooFar: "Move a little closer",
  tooClose: "Move slightly away",
  tooDark: "Find a little more light",
  backlit: "Turn away from the bright light",
  ready: "Perfect. Hold still",
};

/** How long a face has to stay aligned and still before the countdown. */
export const HOLD_MS = 900;
/** How long a new instruction has to hold before it replaces the one shown. */
export const SWITCH_MS = 400;

const OVAL_WIDTH = 0.62;
const OVAL_ASPECT = 1.32;
const OVAL_CENTRE_Y = 0.44;
const OVAL_MAX_HEIGHT = 0.6;

/**
 * Where the oval sits: a little above the middle, where the eyes are when a
 * phone is held upright at arm's length. Amazon places its own oval per session
 * once its check starts, so the two are close rather than identical.
 */
export function ovalFor(display: Size): Oval {
  let width = display.width * OVAL_WIDTH;
  let height = width * OVAL_ASPECT;
  const tallest = display.height * OVAL_MAX_HEIGHT;
  if (height > tallest) {
    height = tallest;
    width = height / OVAL_ASPECT;
  }
  return { cx: display.width / 2, cy: display.height * OVAL_CENTRE_Y, width, height };
}

/**
 * A box from the camera's own pixels to where it appears on screen: the
 * preview fills the screen (`object-cover`, so the sides or the top are cut
 * off) and is mirrored, like a selfie camera.
 */
export function toDisplay(box: Box, video: Size, display: Size): Box {
  const scale = Math.max(display.width / video.width, display.height / video.height);
  const offsetX = (display.width - video.width * scale) / 2;
  const offsetY = (display.height - video.height * scale) / 2;
  const width = box.width * scale;
  return {
    x: display.width - (box.x * scale + offsetX) - width,
    y: box.y * scale + offsetY,
    width,
    height: box.height * scale,
  };
}

/** Mean brightness (Rec. 601 luma, 0–255) of an RGBA buffer, or of a rectangle in it. */
export function lumaOf(pixels: Uint8ClampedArray, width: number, rect?: Box): number {
  const height = Math.floor(pixels.length / 4 / width);
  const left = Math.max(0, Math.floor(rect?.x ?? 0));
  const top = Math.max(0, Math.floor(rect?.y ?? 0));
  const right = Math.min(width, Math.ceil(rect ? rect.x + rect.width : width));
  const bottom = Math.min(height, Math.ceil(rect ? rect.y + rect.height : height));
  let total = 0;
  let count = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = (y * width + x) * 4;
      total += 0.299 * (pixels[i] ?? 0) + 0.587 * (pixels[i + 1] ?? 0) + 0.114 * (pixels[i + 2] ?? 0);
      count += 1;
    }
  }
  return count === 0 ? 0 : total / count;
}

/** What one frame showed: faces in display pixels, and how bright things were. */
export interface Reading {
  faces: Box[];
  /** Brightness of the face, when there is exactly one to measure. */
  faceLuma: number | null;
  frameLuma: number;
}

export interface Checks {
  oneFace: boolean;
  distance: boolean;
  light: boolean;
}

/**
 * Two sets of lines: the tighter one a face has to cross to count as aligned,
 * and the looser one it has to cross to stop counting. Without the gap, a face
 * resting on a line would flip the words back and forth every frame.
 */
const LINES = {
  enter: { near: 0.6, far: 1.0, dx: 0.14, dy: 0.15, dark: 70, backlight: 70 },
  stay: { near: 0.55, far: 1.05, dx: 0.18, dy: 0.2, dark: 60, backlight: 80 },
} as const;
/** A face this bright or brighter isn't backlit, whatever is behind it. */
const BRIGHT_ENOUGH = 110;

export function assess(
  reading: Reading,
  oval: Oval,
  wasAligned: boolean,
): { issue: Issue | null; checks: Checks } {
  const lines = wasAligned ? LINES.stay : LINES.enter;
  const found = new Set<Issue>();
  const [only] = reading.faces;
  const count = reading.faces.length;

  const luma = reading.faceLuma ?? reading.frameLuma;
  const dark = luma < lines.dark;
  const backlit = reading.frameLuma - luma > lines.backlight && luma < BRIGHT_ENOUGH;
  // A dim face in front of a bright window is backlit, not in a dark room:
  // more light won't help, turning away from the window will.
  if (backlit) found.add("backlit");
  else if (dark) found.add("tooDark");

  let placed = false;
  if (count === 0) found.add("noFace");
  else if (count > 1) found.add("manyFaces");
  else if (only) {
    const size = only.width / oval.width;
    const dx = Math.abs(only.x + only.width / 2 - oval.cx) / oval.width;
    const dy = Math.abs(only.y + only.height / 2 - oval.cy) / oval.height;
    const centred = dx <= lines.dx && dy <= lines.dy;
    if (!centred) found.add("offCentre");
    else if (size < lines.near) found.add("tooFar");
    else if (size > lines.far) found.add("tooClose");
    else placed = true;
  }

  return {
    issue: PRIORITY.find((issue) => found.has(issue)) ?? null,
    checks: { oneFace: count === 1, distance: placed, light: !dark && !backlit },
  };
}

export interface GuideState {
  /** The instruction on screen, after smoothing. */
  shown: Instruction;
  checks: Checks;
  /** How much of the hold is done, 0 to 1. */
  hold: number;
  /** Aligned, still for the whole hold, and the screen says so. */
  ready: boolean;
}

/** A move between readings bigger than this (× the oval's width) isn't holding still. */
const STILL = 0.04;

/** Turns frame-by-frame readings into calm instructions and a hold that fills. */
export class GuideTracker {
  private shown: Instruction | null = null;
  private candidate: Instruction | null = null;
  private candidateSince = 0;
  private aligned = false;
  private lastCentre: { x: number; y: number } | null = null;
  private stillSince: number | null = null;
  private readonly oval: Oval;

  constructor(oval: Oval) {
    this.oval = oval;
  }

  update(reading: Reading, now: number): GuideState {
    const { issue, checks } = assess(reading, this.oval, this.aligned);
    this.aligned = issue === null;
    this.trackStillness(reading, now);

    const next: Instruction = issue ?? "ready";
    if (this.shown === null || next === this.shown) {
      this.shown = next;
      this.candidate = next;
      this.candidateSince = now;
    } else if (next !== this.candidate) {
      this.candidate = next;
      this.candidateSince = now;
    } else if (now - this.candidateSince >= SWITCH_MS) {
      this.shown = next;
    }

    const hold =
      this.aligned && this.stillSince !== null ? Math.min(1, (now - this.stillSince) / HOLD_MS) : 0;
    return { shown: this.shown, checks, hold, ready: this.shown === "ready" && hold >= 1 };
  }

  reset(): void {
    this.shown = null;
    this.candidate = null;
    this.candidateSince = 0;
    this.aligned = false;
    this.lastCentre = null;
    this.stillSince = null;
  }

  private trackStillness(reading: Reading, now: number): void {
    const [face] = reading.faces;
    const centre = face && reading.faces.length === 1
      ? { x: face.x + face.width / 2, y: face.y + face.height / 2 }
      : null;
    if (!this.aligned || !centre) {
      this.stillSince = null;
    } else {
      const moved = this.lastCentre
        ? Math.hypot(centre.x - this.lastCentre.x, centre.y - this.lastCentre.y) / this.oval.width
        : 0;
      if (this.stillSince === null || moved > STILL) this.stillSince = now;
    }
    this.lastCentre = centre;
  }
}
