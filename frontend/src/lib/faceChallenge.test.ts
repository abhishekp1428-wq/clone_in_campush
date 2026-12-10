import { describe, expect, it } from "vitest";
import {
  ChallengeTracker,
  CROWD_MS,
  LOST_MS,
  measure,
  MOVE_MS,
  pitchOf,
  SETTLE_MS,
  type ChallengeState,
  type FaceSample,
  type Move,
} from "./faceChallenge";

const STRAIGHT: FaceSample = { faces: 1, yaw: 0, pitch: 0, blink: 0.05, smile: 0.05, jaw: 0.05, size: 0.35 };
const SHOWN: Record<Move, FaceSample> = {
  turn_left: { ...STRAIGHT, yaw: 0.25 },
  turn_right: { ...STRAIGHT, yaw: -0.25 },
  look_up: { ...STRAIGHT, pitch: 0.32 },
  look_down: { ...STRAIGHT, pitch: -0.32 },
  blink: { ...STRAIGHT, blink: 0.9 },
  smile: { ...STRAIGHT, smile: 0.85 },
  open_mouth: { ...STRAIGHT, jaw: 0.75 },
};

/** Feeds samples one frame (80 ms) apart and keeps every state, starting at `at`. */
function feed(tracker: ChallengeTracker, samples: FaceSample[], at = { now: 0 }): ChallengeState[] {
  return samples.map((sample) => {
    at.now += 80;
    return tracker.update(sample, at.now);
  });
}

const captures = (states: ChallengeState[]) =>
  states.filter((state) => state.stage !== "failed" && state.capture).length;

/** Enough straight frames to cover the beat after a move. */
const beat = (sample = STRAIGHT) => Array.from({ length: Math.ceil(SETTLE_MS / 80) + 1 }, () => sample);

/** A tracker past its straight photo, with the server's first move revealed. */
function started(first: Move, total = 3, at = { now: 0 }): ChallengeTracker {
  const tracker = new ChallengeTracker(total, 0);
  feed(tracker, [STRAIGHT, STRAIGHT], at);
  tracker.reveal(first);
  return tracker;
}

describe("measure", () => {
  it("reads the nose against the face's edges, and averages both eyes and both corners", () => {
    const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
    landmarks[1] = { x: 0.6, y: 0.5 };
    landmarks[234] = { x: 0.3, y: 0.5 };
    landmarks[454] = { x: 0.7, y: 0.5 };
    const scores = new Map([
      ["eyeBlinkLeft", 0.8],
      ["eyeBlinkRight", 0.6],
      ["mouthSmileLeft", 0.2],
      ["jawOpen", 0.55],
    ]);
    const sample = measure(landmarks, scores, 1);
    expect(sample.yaw).toBeCloseTo(0.25);
    expect(sample.blink).toBeCloseTo(0.7);
    expect(sample.smile).toBeCloseTo(0.1);
    expect(sample.jaw).toBeCloseTo(0.55);
    expect(sample.size).toBeCloseTo(0.4);
    expect(sample.pitch).toBe(0);
  });
});

describe("pitchOf", () => {
  // Turned 20 degrees up: the face, which looks along +z, now looks up by sin(20°).
  const angle = (20 * Math.PI) / 180;
  const rows = [
    [1, 0, 0, 0],
    [0, Math.cos(angle), Math.sin(angle), 0],
    [0, -Math.sin(angle), Math.cos(angle), -40],
    [0, 0, 0, 1],
  ];

  it("reads how far the face points up, whichever order the matrix comes in", () => {
    const byRow = rows.flat();
    const byColumn = [0, 1, 2, 3].flatMap((column) => rows.map((row) => row[column] ?? 0));
    expect(pitchOf(byRow)).toBeCloseTo(Math.sin(angle));
    expect(pitchOf(byColumn)).toBeCloseTo(Math.sin(angle));
  });

  it("is level without a matrix", () => {
    expect(pitchOf(undefined)).toBe(0);
    expect(pitchOf([1, 2, 3])).toBe(0);
  });
});

describe("ChallengeTracker", () => {
  it("takes a straight photo, waits for each move from the server, and finishes after the last", () => {
    const tracker = new ChallengeTracker(3, 0);
    const at = { now: 0 };
    const straight = feed(tracker, [STRAIGHT, STRAIGHT], at);
    expect(straight.at(-1)).toEqual({ stage: "waiting", index: 0, capture: true });
    // Nothing to do until the server says what the first move is.
    expect(feed(tracker, [STRAIGHT, SHOWN.turn_left], at).at(-1)).toEqual({
      stage: "waiting",
      index: 0,
      capture: false,
    });

    tracker.reveal("turn_left");
    const states = [
      ...feed(tracker, [SHOWN.turn_left, SHOWN.turn_left], at),
      ...feed(tracker, beat(), at),
    ];
    expect(captures(states)).toBe(1);
    expect(states.at(-1)).toMatchObject({ stage: "settle", back: true });

    tracker.reveal("look_up");
    const up = [...feed(tracker, [STRAIGHT, SHOWN.look_up, SHOWN.look_up], at), ...feed(tracker, beat(), at)];
    expect(captures(up)).toBe(1);

    tracker.reveal("open_mouth");
    const last = feed(tracker, [STRAIGHT, SHOWN.open_mouth, SHOWN.open_mouth], at);
    expect(last.at(-1)).toEqual({ stage: "done", capture: true });
    expect(feed(tracker, [STRAIGHT], at)).toEqual([{ stage: "done", capture: false }]);
  });

  it("asks the student to relax, open their eyes or look ahead before the straight photo", () => {
    const tracker = new ChallengeTracker(3, 0);
    const [smiling] = feed(tracker, [{ ...STRAIGHT, smile: 0.8 }]);
    expect(smiling).toMatchObject({ stage: "straight", hint: "relax", capture: false });
    const [mouthOpen] = feed(tracker, [{ ...STRAIGHT, jaw: 0.6 }]);
    expect(mouthOpen).toMatchObject({ hint: "relax" });
    const [closed] = feed(tracker, [{ ...STRAIGHT, blink: 0.7 }]);
    expect(closed).toMatchObject({ hint: "openEyes" });
    const [turned] = feed(tracker, [{ ...STRAIGHT, yaw: 0.2 }]);
    expect(turned).toMatchObject({ hint: "lookStraight" });
    const [far] = feed(tracker, [{ ...STRAIGHT, size: 0.1 }]);
    expect(far).toMatchObject({ hint: "closer" });
  });

  it("fills a turn as the head goes, the right way only", () => {
    const tracker = started("turn_right");
    const [wrongWay] = feed(tracker, [SHOWN.turn_left]);
    expect(wrongWay).toMatchObject({ stage: "move", move: "turn_right", progress: 0, capture: false });
    const [halfway] = feed(tracker, [{ ...STRAIGHT, yaw: -0.09 }]);
    expect(halfway).toMatchObject({ progress: 0.5 });
  });

  it("fills a tilt up or down the right way only", () => {
    const up = started("look_up");
    expect(feed(up, [SHOWN.look_down])[0]).toMatchObject({ move: "look_up", progress: 0 });
    expect(feed(up, [{ ...STRAIGHT, pitch: 0.13 }])[0]).toMatchObject({ progress: 0.5 });
    const down = started("look_down");
    expect(feed(down, [SHOWN.look_down, SHOWN.look_down]).at(-1)).toMatchObject({ stage: "settle", capture: true });
  });

  it("measures a move from the straight photo", () => {
    // Someone who smiles a little already has to smile more.
    const tracker = new ChallengeTracker(3, 0);
    const resting = { ...STRAIGHT, smile: 0.3 };
    feed(tracker, [resting, resting]);
    tracker.reveal("smile");
    const states = feed(tracker, [{ ...STRAIGHT, smile: 0.5 }, { ...STRAIGHT, smile: 0.5 }]);
    expect(captures(states)).toBe(0);
  });

  it("waits for the head back in the middle, and for the next move, before going on", () => {
    const at = { now: 0 };
    const tracker = started("turn_left", 3, at);
    feed(tracker, [SHOWN.turn_left, SHOWN.turn_left], at);
    tracker.reveal("smile");
    const stillTurned = feed(tracker, beat(SHOWN.turn_left), at);
    expect(stillTurned.at(-1)).toMatchObject({ stage: "settle", back: false });
    const back = feed(tracker, beat(), at);
    expect(back.at(-1)).toMatchObject({ stage: "move", move: "smile" });
  });

  it("gives the student a move's full time from when the server reveals it", () => {
    const at = { now: 0 };
    const tracker = new ChallengeTracker(3, 0);
    feed(tracker, [STRAIGHT, STRAIGHT], at);
    // The server is slow to answer: waiting is never the student's fault.
    feed(tracker, Array.from({ length: Math.ceil(MOVE_MS / 80) + 5 }, () => STRAIGHT), at);
    tracker.reveal("blink");
    expect(feed(tracker, [STRAIGHT], at)[0]).toMatchObject({ stage: "move", move: "blink" });
    expect(feed(tracker, [SHOWN.blink], at)[0]).toMatchObject({ stage: "settle", capture: true });
  });

  it("doesn't take a photo of a face that's too far away", () => {
    const tracker = started("blink");
    const [far] = feed(tracker, [{ ...SHOWN.blink, size: 0.1 }]);
    expect(far).toMatchObject({ stage: "move", capture: false, hint: "closer" });
  });

  it("fails when the face is gone too long, a second face stays, or a move takes too long", () => {
    const gone = started("blink");
    const empty = { ...STRAIGHT, faces: 0 };
    expect(feed(gone, Array.from({ length: Math.ceil(LOST_MS / 80) + 1 }, () => empty)).at(-1)).toEqual({
      stage: "failed",
      reason: "lost",
    });

    const crowd = new ChallengeTracker(3, 0);
    const two = { ...STRAIGHT, faces: 2 };
    expect(feed(crowd, Array.from({ length: Math.ceil(CROWD_MS / 80) + 1 }, () => two)).at(-1)).toEqual({
      stage: "failed",
      reason: "crowd",
    });

    const at = { now: 0 };
    const slow = started("blink", 3, at);
    expect(feed(slow, Array.from({ length: Math.ceil(MOVE_MS / 80) + 1 }, () => STRAIGHT), at).at(-1)).toEqual({
      stage: "failed",
      reason: "slow",
    });
  });

  it("forgives a face lost for a moment", () => {
    const tracker = started("blink");
    const empty = { ...STRAIGHT, faces: 0 };
    const states = feed(tracker, [empty, empty, empty, SHOWN.blink]);
    expect(captures(states)).toBe(1);
  });
});
