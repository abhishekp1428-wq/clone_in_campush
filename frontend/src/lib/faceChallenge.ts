/**
 * The human check's moves, as the phone sees them.
 *
 * The server picks three moves for each check and reveals them one at a time:
 * the first once the photo looking straight at the camera has reached it, each
 * next one once the last move's photo has. This walks the student through them
 * with readings from the face model, and says when to take each photo: one
 * looking straight at the camera, then one at the height of each move. The
 * server reads those photos with the same model and judges them with gentler
 * lines (backend `app/modules/verification/challenges.py`), so a photo taken
 * here passes there even after JPEG has nudged its numbers.
 *
 * Nothing here decides whether anyone is real. It only decides when to take
 * a photo and what to say meanwhile.
 */

export type Move = "turn_left" | "turn_right" | "blink" | "smile" | "look_up" | "look_down" | "open_mouth";

/** What one frame showed. Measured in the camera's own picture, not mirrored. */
export interface FaceSample {
  faces: number;
  /** Nose tip from the middle of the face, as a share of its width; positive is the student's left. */
  yaw: number;
  /** How far the face points up: the sine of the angle (+0.26 at 15 degrees up), negative looking down. */
  pitch: number;
  /** How closed the eyes are, 0 to 1. */
  blink: number;
  /** How much the mouth smiles, 0 to 1. */
  smile: number;
  /** How open the mouth is, 0 to 1. */
  jaw: number;
  /** The face's width as a share of the picture's width. */
  size: number;
}

/** A sample for a frame without exactly one face to measure. */
export const noSample = (faces: number): FaceSample => ({
  faces,
  yaw: 0,
  pitch: 0,
  blink: 0,
  smile: 0,
  jaw: 0,
  size: 0,
});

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

/**
 * How far up the face points, from the model's 4x4 face transform. The
 * transform turns the face model, which looks along +z, into the camera's space
 * (y up); the upward part of its third column is the answer. The runtime hands
 * the matrix over flattened without saying in which order, so the order is read
 * from the matrix itself: its translation (the face is tens of centimetres in
 * front of the camera) sits at 12 to 14 when it's column by column, and at 3, 7
 * and 11 when it's row by row.
 */
export function pitchOf(matrix: readonly number[] | undefined): number {
  if (!matrix || matrix.length !== 16) return 0;
  const byColumn = Math.abs(matrix[14] ?? 0) >= Math.abs(matrix[11] ?? 0);
  return (byColumn ? matrix[9] : matrix[6]) ?? 0;
}

/** A sample from one face's landmarks (x and y as shares of the picture), blendshape scores and transform. */
export function measure(
  landmarks: readonly Point[],
  scores: ReadonlyMap<string, number>,
  faces: number,
  pose?: readonly number[],
): FaceSample {
  const nose = landmarks[NOSE_TIP]?.x ?? 0;
  const right = landmarks[FACE_RIGHT_EDGE]?.x ?? 0;
  const left = landmarks[FACE_LEFT_EDGE]?.x ?? 0;
  const width = Math.abs(left - right);
  const xs = landmarks.map((point) => point.x);
  return {
    faces,
    yaw: width > 0 ? (nose - (left + right) / 2) / width : 0,
    pitch: pitchOf(pose),
    blink: average(scores, "eyeBlinkLeft", "eyeBlinkRight"),
    smile: average(scores, "mouthSmileLeft", "mouthSmileRight"),
    jaw: average(scores, "jawOpen"),
    size: xs.length ? Math.max(...xs) - Math.min(...xs) : 0,
  };
}

/** Looking straight on, for the first photo. */
const STRAIGHT_YAW = 0.08;
const OPEN_EYES = 0.3;
const RELAXED = 0.35;
const MOUTH_CLOSED = 0.3;
/** About 20 degrees of turn (the server asks for about 13). */
export const TURN = 0.18;
/** About 15 degrees up or down (the server asks for about 10). */
const LOOK = 0.26;
const BLINK = 0.6;
const SMILE = 0.55;
const SMILE_GAIN = 0.25;
const JAW = 0.5;
const JAW_GAIN = 0.35;
/** Back to the middle after a turn or a tilt, eyes open after a blink. */
const BACK = 0.08;
const LOOK_BACK = 0.1;
const EYES_BACK = 0.35;
/** Too far away to read well: the face this narrow. */
const MIN_SIZE = 0.2;
/** A move has to show in this many frames in a row (a blink in one: it's quick). */
const FRAMES_TO_COUNT = 2;
/** A short beat between moves, so the tick is seen before the next ask. */
export const SETTLE_MS = 500;
/** Each move, and getting back to the middle after it, has this long. */
export const MOVE_MS = 12_000;
/** Faces can be lost for a moment (a hand, a blink of the light); not longer. */
export const LOST_MS = 2500;
export const CROWD_MS = 1000;

export type Failure = "lost" | "crowd" | "slow";

export type Hint = "closer" | "relax" | "openEyes" | "lookStraight" | null;

export type ChallengeState =
  | { stage: "straight"; hint: Hint; capture: boolean }
  /** A photo is with the server; the move numbered `index` comes back from it. */
  | { stage: "waiting"; index: number; capture: boolean }
  | { stage: "move"; index: number; move: Move; progress: number; hint: Hint; capture: boolean }
  | { stage: "settle"; index: number; move: Move; back: boolean; capture: boolean }
  /** Every photo is taken (`capture`: the last one is this frame); the server decides. */
  | { stage: "done"; capture: boolean }
  | { stage: "failed"; reason: Failure };

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** How far along a move is, 0 to 1, against the straight photo. */
export function progressOf(move: Move, straight: FaceSample, now: FaceSample): number {
  switch (move) {
    case "turn_left":
      return clamp((now.yaw - straight.yaw) / TURN);
    case "turn_right":
      return clamp((straight.yaw - now.yaw) / TURN);
    case "look_up":
      return clamp((now.pitch - straight.pitch) / LOOK);
    case "look_down":
      return clamp((straight.pitch - now.pitch) / LOOK);
    case "blink":
      return clamp(now.blink / BLINK);
    case "smile":
      return Math.min(clamp(now.smile / SMILE), clamp((now.smile - straight.smile) / SMILE_GAIN));
    case "open_mouth":
      return Math.min(clamp(now.jaw / JAW), clamp((now.jaw - straight.jaw) / JAW_GAIN));
  }
}

function isBack(move: Move, straight: FaceSample, now: FaceSample): boolean {
  if (move === "turn_left" || move === "turn_right") return Math.abs(now.yaw - straight.yaw) <= BACK;
  if (move === "look_up" || move === "look_down") return Math.abs(now.pitch - straight.pitch) <= LOOK_BACK;
  if (move === "blink") return now.blink <= EYES_BACK;
  return true;
}

/**
 * Feeds on one sample per frame and says what to show, and (`capture`) when
 * the frame just read should become a photo: the straight one, then each
 * move's as it's caught. The moves come from the server one at a time
 * (`reveal`); until the next one has come, the student holds still.
 */
export class ChallengeTracker {
  private readonly total: number;
  private straight: FaceSample | null = null;
  private next: Move | null = null;
  private move: Move | null = null;
  private index = 0;
  private stage: "straight" | "waiting" | "move" | "settle" | "done" | "failed" = "straight";
  private failure: Failure = "slow";
  private streak = 0;
  private stageSince: number;
  private moveSince: number;
  private lostSince: number | null = null;
  private crowdSince: number | null = null;

  /** `total`: how many moves the server will ask for. */
  constructor(total: number, now: number) {
    this.total = total;
    this.stageSince = now;
    this.moveSince = now;
  }

  /** The server's next move, as soon as it says what it is. */
  reveal(move: Move): void {
    this.next = move;
  }

  update(sample: FaceSample, now: number): ChallengeState {
    if (this.stage === "done") return { stage: "done", capture: false };
    if (this.stage === "failed") return { stage: "failed", reason: this.failure };

    this.lostSince = sample.faces === 0 ? (this.lostSince ?? now) : null;
    this.crowdSince = sample.faces > 1 ? (this.crowdSince ?? now) : null;
    if (this.lostSince !== null && now - this.lostSince >= LOST_MS) return this.fail("lost");
    if (this.crowdSince !== null && now - this.crowdSince >= CROWD_MS) return this.fail("crowd");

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
              : sample.smile > RELAXED || sample.jaw > MOUTH_CLOSED
                ? "relax"
                : null;
      const ready = one && hint === null;
      this.streak = ready ? this.streak + 1 : 0;
      if (this.streak >= FRAMES_TO_COUNT) {
        this.straight = sample;
        this.streak = 0;
        this.stage = "waiting";
        this.stageSince = now;
        return { stage: "waiting", index: 0, capture: true };
      }
      return { stage: "straight", hint, capture: false };
    }

    if (this.stage === "waiting") {
      if (this.next === null) return { stage: "waiting", index: this.index, capture: false };
      this.toMove(now);
      return this.update(sample, now);
    }

    const move = this.move as Move;
    const straight = this.straight as FaceSample;
    if (this.stage === "settle") {
      const back = one && isBack(move, straight, sample);
      if (!back && now - this.moveSince >= MOVE_MS) return this.fail("slow");
      if (back && now - this.stageSince >= SETTLE_MS && this.next !== null) {
        this.index += 1;
        this.toMove(now);
        return this.update(sample, now);
      }
      return { stage: "settle", index: this.index, move, back, capture: false };
    }

    if (now - this.moveSince >= MOVE_MS) return this.fail("slow");
    const progress = one ? progressOf(move, straight, sample) : 0;
    const closeEnough = one && sample.size >= MIN_SIZE;
    const showing = closeEnough && progress >= 1;
    this.streak = showing ? this.streak + 1 : 0;
    const needed = move === "blink" ? 1 : FRAMES_TO_COUNT;
    if (this.streak >= needed) {
      this.streak = 0;
      if (this.index + 1 >= this.total) {
        this.stage = "done";
        return { stage: "done", capture: true };
      }
      this.stage = "settle";
      this.stageSince = now;
      return { stage: "settle", index: this.index, move, back: false, capture: true };
    }
    const hint: Hint = one && !closeEnough ? "closer" : null;
    return { stage: "move", index: this.index, move, progress, hint, capture: false };
  }

  private toMove(now: number) {
    this.move = this.next;
    this.next = null;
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
