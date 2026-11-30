/**
 * The human check's moves, as the phone sees them.
 *
 * The server picks three moves for each check; this walks the student through
 * them with readings from the face model, and says when to take each photo:
 * one looking straight at the camera, then one at the height of each move.
 * The server reads those photos with the same model and judges them with
 * gentler lines (backend `app/modules/verification/challenges.py`), so a photo
 * taken here passes there even after JPEG has nudged its numbers.
 *
 * Nothing here decides whether anyone is real. It only decides when to take
 * a photo and what to say meanwhile.
 */

export type Move = "turn_left" | "turn_right" | "blink" | "smile";

/** What one frame showed. Measured in the camera's own picture, not mirrored. */
export interface FaceSample {
  faces: number;
  /** Nose tip from the middle of the face, as a share of its width; positive is the student's left. */
  yaw: number;
  /** How closed the eyes are, 0 to 1. */
  blink: number;
  /** How much the mouth smiles, 0 to 1. */
  smile: number;
  /** The face's width as a share of the picture's width. */
  size: number;
}

/** MediaPipe face-mesh landmarks the measures use. */
const NOSE_TIP = 1;
const FACE_RIGHT_EDGE = 234;
const FACE_LEFT_EDGE = 454;

interface Point {
  x: number;
  y: number;
}

const average = (scores: ReadonlyMap<string, number>, ...names: string[]) =>
  names.reduce((sum, name) => sum + (scores.get(name) ?? 0), 0) / names.length;

/** A sample from one face's landmarks (x and y as shares of the picture) and blendshape scores. */
export function measure(landmarks: readonly Point[], scores: ReadonlyMap<string, number>, faces: number): FaceSample {
  const nose = landmarks[NOSE_TIP]?.x ?? 0;
  const right = landmarks[FACE_RIGHT_EDGE]?.x ?? 0;
  const left = landmarks[FACE_LEFT_EDGE]?.x ?? 0;
  const width = Math.abs(left - right);
  const xs = landmarks.map((point) => point.x);
  return {
    faces,
    yaw: width > 0 ? (nose - (left + right) / 2) / width : 0,
    blink: average(scores, "eyeBlinkLeft", "eyeBlinkRight"),
    smile: average(scores, "mouthSmileLeft", "mouthSmileRight"),
    size: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
  };
}

/** Looking straight on, for the first photo. */
const STRAIGHT_YAW = 0.08;
const OPEN_EYES = 0.3;
const RELAXED = 0.35;
/** About 20 degrees of turn (the server asks for about 13). */
export const TURN = 0.18;
const BLINK = 0.6;
const SMILE = 0.55;
const SMILE_GAIN = 0.25;
/** Back to the middle after a turn, eyes open after a blink. */
const BACK = 0.08;
const EYES_BACK = 0.35;
/** Too far away to read well: the face this narrow. */
const MIN_SIZE = 0.2;
/** A move has to show in this many frames in a row (a blink in one: it's quick). */
const FRAMES_TO_COUNT = 2;
/** A short beat between moves, so the tick is seen before the next ask. */
export const SETTLE_MS = 500;
/** Each move, including getting back to the middle, has this long. */
export const MOVE_MS = 12_000;
/** Faces can be lost for a moment (a hand, a blink of the light); not longer. */
export const LOST_MS = 2500;
export const CROWD_MS = 1000;

export type Failure = "lost" | "crowd" | "slow";

export type Hint = "closer" | "relax" | "openEyes" | "lookStraight" | null;

export type ChallengeState =
  | { stage: "straight"; hint: Hint; capture: boolean }
  | { stage: "move"; index: number; move: Move; progress: number; hint: Hint; capture: boolean }
  | { stage: "settle"; index: number; move: Move; back: boolean; capture: boolean }
  | { stage: "done" }
  | { stage: "failed"; reason: Failure };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** How far along a move is, 0 to 1, against the straight photo. */
export function progressOf(move: Move, straight: FaceSample, now: FaceSample): number {
  switch (move) {
    case "turn_left":
      return clamp((now.yaw - straight.yaw) / TURN);
    case "turn_right":
      return clamp((straight.yaw - now.yaw) / TURN);
    case "blink":
      return clamp(now.blink / BLINK);
    case "smile":
      return Math.min(clamp(now.smile / SMILE), clamp((now.smile - straight.smile) / SMILE_GAIN));
  }
}

function isBack(move: Move, straight: FaceSample, now: FaceSample): boolean {
  if (move === "turn_left" || move === "turn_right") return Math.abs(now.yaw - straight.yaw) <= BACK;
  if (move === "blink") return now.blink <= EYES_BACK;
  return true;
}

/**
 * Feeds on one sample per frame and says what to show, and (`capture`) when
 * the frame just read should become a photo: the straight one as the first
 * move begins, then each move's as it's caught.
 */
export class ChallengeTracker {
  private readonly moves: readonly Move[];
  private straight: FaceSample | null = null;
  private index = 0;
  private stage: "straight" | "move" | "settle" | "done" | "failed" = "straight";
  private failure: Failure = "slow";
  private streak = 0;
  private stageSince: number;
  private moveSince: number;
  private lostSince: number | null = null;
  private crowdSince: number | null = null;

  constructor(moves: readonly Move[], now: number) {
    this.moves = moves;
    this.stageSince = now;
    this.moveSince = now;
  }

  update(sample: FaceSample, now: number): ChallengeState {
    if (this.stage === "done") return { stage: "done" };
    if (this.stage === "failed") return { stage: "failed", reason: this.failure };

    this.lostSince = sample.faces === 0 ? (this.lostSince ?? now) : null;
    this.crowdSince = sample.faces > 1 ? (this.crowdSince ?? now) : null;
    if (this.lostSince !== null && now - this.lostSince >= LOST_MS) return this.fail("lost");
    if (this.crowdSince !== null && now - this.crowdSince >= CROWD_MS) return this.fail("crowd");
    if (now - this.moveSince >= MOVE_MS) return this.fail("slow");

    const one = sample.faces === 1;
    if (this.stage === "straight") {
      const hint = !one
        ? null
        : sample.size < MIN_SIZE
          ? "closer"
          : Math.abs(sample.yaw) > STRAIGHT_YAW
            ? "lookStraight"
            : sample.blink > OPEN_EYES
              ? "openEyes"
              : sample.smile > RELAXED
                ? "relax"
                : null;
      const ready = one && hint === null;
      this.streak = ready ? this.streak + 1 : 0;
      if (this.streak >= FRAMES_TO_COUNT) {
        this.straight = sample;
        this.toMove(0, now);
        return { stage: "move", index: 0, move: this.moves[0] as Move, progress: 0, hint: null, capture: true };
      }
      return { stage: "straight", hint, capture: false };
    }

    const move = this.moves[this.index] as Move;
    const straight = this.straight as FaceSample;
    if (this.stage === "settle") {
      // After the last move there's nowhere to come back for: only the beat.
      const last = this.index + 1 >= this.moves.length;
      const back = last || (one && isBack(move, straight, sample));
      if (back && now - this.stageSince >= SETTLE_MS) {
        if (last) {
          this.stage = "done";
          return { stage: "done" };
        }
        this.toMove(this.index + 1, now);
        return this.update(sample, now);
      }
      return { stage: "settle", index: this.index, move, back, capture: false };
    }

    const progress = one ? progressOf(move, straight, sample) : 0;
    const closeEnough = one && sample.size >= MIN_SIZE;
    const showing = closeEnough && progress >= 1;
    this.streak = showing ? this.streak + 1 : 0;
    const needed = move === "blink" ? 1 : FRAMES_TO_COUNT;
    if (this.streak >= needed) {
      this.streak = 0;
      this.stage = "settle";
      this.stageSince = now;
      return { stage: "settle", index: this.index, move, back: false, capture: true };
    }
    const hint: Hint = one && !closeEnough ? "closer" : null;
    return { stage: "move", index: this.index, move, progress, hint, capture: false };
  }

  private toMove(index: number, now: number) {
    this.index = index;
    this.stage = "move";
    this.streak = 0;
    this.stageSince = now;
    this.moveSince = now;
  }

  private fail(reason: Failure): ChallengeState {
    this.stage = "failed";
    this.failure = reason;
    return { stage: "failed", reason };
  }
}
