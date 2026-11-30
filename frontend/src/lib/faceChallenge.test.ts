import { describe, expect, it } from "vitest";
import {
  ChallengeTracker,
  CROWD_MS,
  LOST_MS,
  measure,
  MOVE_MS,
  SETTLE_MS,
  type ChallengeState,
  type FaceSample,
  type Move,
} from "./faceChallenge";

const STRAIGHT: FaceSample = { faces: 1, yaw: 0, blink: 0.05, smile: 0.05, size: 0.35 };
const SHOWN: Record<Move, FaceSample> = {
  turn_left: { ...STRAIGHT, yaw: 0.25 },
  turn_right: { ...STRAIGHT, yaw: -0.25 },
  blink: { ...STRAIGHT, blink: 0.9 },
  smile: { ...STRAIGHT, smile: 0.85 },
};

/** Feeds samples one frame (80 ms) apart and keeps every state, starting at `at`. */
function feed(tracker: ChallengeTracker, samples: FaceSample[], at = { now: 0 }): ChallengeState[] {
  return samples.map((sample) => {
    at.now += 80;
    return tracker.update(sample, at.now);
  });
}

const captures = (states: ChallengeState[]) =>
  states.filter((state) => state.stage !== "done" && state.stage !== "failed" && state.capture).length;

/** Enough straight frames to cover the beat after a move. */
const beat = (sample = STRAIGHT) => Array.from({ length: Math.ceil(SETTLE_MS / 80) + 1 }, () => sample);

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
    ]);
    const sample = measure(landmarks, scores, 1);
    expect(sample.yaw).toBeCloseTo(0.25);
    expect(sample.blink).toBeCloseTo(0.7);
    expect(sample.smile).toBeCloseTo(0.1);
    expect(sample.size).toBeCloseTo(0.4);
  });
});

describe("ChallengeTracker", () => {
  it("takes a straight photo, then one per move, and finishes", () => {
    const moves: Move[] = ["turn_left", "blink", "smile"];
    const tracker = new ChallengeTracker(moves, 0);
    const at = { now: 0 };
    const states = [
      ...feed(tracker, [STRAIGHT, STRAIGHT], at),
      ...feed(tracker, [SHOWN.turn_left, SHOWN.turn_left], at),
      ...feed(tracker, beat(), at),
      ...feed(tracker, [SHOWN.blink], at),
      ...feed(tracker, beat(), at),
      ...feed(tracker, [SHOWN.smile, SHOWN.smile], at),
      ...feed(tracker, beat(SHOWN.smile), at),
    ];
    expect(captures(states)).toBe(4);
    expect(states.at(-1)).toEqual({ stage: "done" });
  });

  it("asks the student to relax, open their eyes or look ahead before the straight photo", () => {
    const tracker = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    const [smiling] = feed(tracker, [{ ...STRAIGHT, smile: 0.8 }]);
    expect(smiling).toMatchObject({ stage: "straight", hint: "relax", capture: false });
    const [closed] = feed(tracker, [{ ...STRAIGHT, blink: 0.7 }]);
    expect(closed).toMatchObject({ hint: "openEyes" });
    const [turned] = feed(tracker, [{ ...STRAIGHT, yaw: 0.2 }]);
    expect(turned).toMatchObject({ hint: "lookStraight" });
    const [far] = feed(tracker, [{ ...STRAIGHT, size: 0.1 }]);
    expect(far).toMatchObject({ hint: "closer" });
  });

  it("fills a turn as the head goes, the right way only", () => {
    const tracker = new ChallengeTracker(["turn_right", "blink", "smile"], 0);
    feed(tracker, [STRAIGHT, STRAIGHT]);
    const [wrongWay] = feed(tracker, [SHOWN.turn_left]);
    expect(wrongWay).toMatchObject({ stage: "move", move: "turn_right", progress: 0, capture: false });
    const [halfway] = feed(tracker, [{ ...STRAIGHT, yaw: -0.09 }]);
    expect(halfway).toMatchObject({ progress: 0.5 });
  });

  it("measures a move from the straight photo", () => {
    // Someone who smiles a little already has to smile more.
    const tracker = new ChallengeTracker(["smile", "blink", "turn_left"], 0);
    const resting = { ...STRAIGHT, smile: 0.3 };
    feed(tracker, [resting, resting]);
    const states = feed(tracker, [{ ...STRAIGHT, smile: 0.5 }, { ...STRAIGHT, smile: 0.5 }]);
    expect(captures(states)).toBe(0);
  });

  it("waits for the head back in the middle before the next move", () => {
    const tracker = new ChallengeTracker(["turn_left", "smile", "blink"], 0);
    const at = { now: 0 };
    feed(tracker, [STRAIGHT, STRAIGHT, SHOWN.turn_left, SHOWN.turn_left], at);
    const stillTurned = feed(tracker, beat(SHOWN.turn_left), at);
    expect(stillTurned.at(-1)).toMatchObject({ stage: "settle", back: false });
    const back = feed(tracker, beat(), at);
    expect(back.at(-1)).toMatchObject({ stage: "move", move: "smile" });
  });

  it("doesn't take a photo of a face that's too far away", () => {
    const tracker = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    feed(tracker, [STRAIGHT, STRAIGHT]);
    const [far] = feed(tracker, [{ ...SHOWN.blink, size: 0.1 }]);
    expect(far).toMatchObject({ stage: "move", capture: false, hint: "closer" });
  });

  it("fails when the face is gone too long, a second face stays, or a move takes too long", () => {
    const gone = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    feed(gone, [STRAIGHT, STRAIGHT]);
    const empty = { ...STRAIGHT, faces: 0 };
    expect(feed(gone, Array.from({ length: Math.ceil(LOST_MS / 80) + 1 }, () => empty)).at(-1)).toEqual({
      stage: "failed",
      reason: "lost",
    });

    const crowd = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    const two = { ...STRAIGHT, faces: 2 };
    expect(feed(crowd, Array.from({ length: Math.ceil(CROWD_MS / 80) + 1 }, () => two)).at(-1)).toEqual({
      stage: "failed",
      reason: "crowd",
    });

    const slow = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    const at = { now: 0 };
    feed(slow, [STRAIGHT, STRAIGHT], at);
    expect(feed(slow, Array.from({ length: Math.ceil(MOVE_MS / 80) + 1 }, () => STRAIGHT), at).at(-1)).toEqual({
      stage: "failed",
      reason: "slow",
    });
  });

  it("forgives a face lost for a moment", () => {
    const tracker = new ChallengeTracker(["blink", "smile", "turn_left"], 0);
    const empty = { ...STRAIGHT, faces: 0 };
    const states = feed(tracker, [STRAIGHT, STRAIGHT, empty, empty, empty, SHOWN.blink]);
    expect(captures(states)).toBe(2);
  });
});
