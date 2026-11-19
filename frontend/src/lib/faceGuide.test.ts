import { describe, expect, it } from "vitest";
import {
  assess,
  GuideTracker,
  HOLD_MS,
  INSTRUCTION_TEXT,
  lumaOf,
  ovalFor,
  SWITCH_MS,
  toDisplay,
  type Box,
  type Oval,
  type Reading,
} from "./faceGuide";

const PHONE = { width: 390, height: 844 };
const OVAL: Oval = ovalFor(PHONE);

/** A face `size` × the oval's width, its centre moved by (dx, dy) × the oval. */
function face(size = 0.8, dx = 0, dy = 0): Box {
  const width = OVAL.width * size;
  const height = width * 1.2;
  return {
    x: OVAL.cx + dx * OVAL.width - width / 2,
    y: OVAL.cy + dy * OVAL.height - height / 2,
    width,
    height,
  };
}

function reading(faces: Box[], faceLuma: number | null = 140, frameLuma = 130): Reading {
  return { faces, faceLuma, frameLuma };
}

const centreOf = (box: Box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });

describe("ovalFor", () => {
  it("sits a little above the middle, 62% of the width, taller than wide", () => {
    expect(OVAL.cx).toBeCloseTo(195);
    expect(OVAL.cy).toBeCloseTo(844 * 0.44);
    expect(OVAL.width).toBeCloseTo(390 * 0.62);
    expect(OVAL.height).toBeCloseTo(390 * 0.62 * 1.32);
  });

  it("shrinks to fit a short screen", () => {
    const oval = ovalFor({ width: 390, height: 400 });
    expect(oval.height).toBeCloseTo(240);
    expect(oval.width).toBeCloseTo(240 / 1.32);
  });
});

describe("toDisplay", () => {
  const video = { width: 640, height: 480 };

  it("maps the video's centre to the screen's centre through the cover crop", () => {
    const mapped = toDisplay({ x: 270, y: 190, width: 100, height: 100 }, video, PHONE);
    const scale = 844 / 480;
    expect(mapped.width).toBeCloseTo(100 * scale);
    expect(centreOf(mapped).x).toBeCloseTo(195);
    expect(centreOf(mapped).y).toBeCloseTo(422);
  });

  it("mirrors, like the preview the student sees", () => {
    const right = toDisplay({ x: 360, y: 190, width: 40, height: 40 }, video, PHONE);
    expect(centreOf(right).x).toBeLessThan(195);
  });
});

describe("lumaOf", () => {
  const solid = (value: number, count: number) =>
    new Uint8ClampedArray(Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? 255 : value)));

  it("is 255 for white and 0 for black", () => {
    expect(lumaOf(solid(255, 16), 4)).toBeCloseTo(255);
    expect(lumaOf(solid(0, 16), 4)).toBe(0);
  });

  it("reads only inside the rectangle when given one", () => {
    // 4×2: the left half white, the right half black.
    const pixels = new Uint8ClampedArray(4 * 2 * 4);
    for (let y = 0; y < 2; y++) {
      for (let x = 0; x < 2; x++) pixels.set([255, 255, 255, 255], (y * 4 + x) * 4);
      for (let x = 2; x < 4; x++) pixels.set([0, 0, 0, 255], (y * 4 + x) * 4);
    }
    expect(lumaOf(pixels, 4, { x: 0, y: 0, width: 2, height: 2 })).toBeCloseTo(255);
    expect(lumaOf(pixels, 4, { x: 2, y: 0, width: 2, height: 2 })).toBe(0);
    expect(lumaOf(pixels, 4)).toBeCloseTo(127.5);
  });

  it("clamps a rectangle that runs off the frame", () => {
    const pixels = new Uint8ClampedArray(2 * 2 * 4).fill(255);
    expect(lumaOf(pixels, 2, { x: -5, y: -5, width: 50, height: 50 })).toBeCloseTo(255);
  });
});

describe("assess", () => {
  it.each([
    ["noFace", reading([])],
    ["manyFaces", reading([face(), face(0.5, 0.3)])],
    ["offCentre", reading([face(0.8, 0.3)])],
    ["tooFar", reading([face(0.4)])],
    ["tooClose", reading([face(1.2)])],
    ["tooDark", reading([face()], 40, 40)],
    ["backlit", reading([face()], 90, 200)],
  ] as const)("says %s", (issue, input) => {
    expect(assess(input, OVAL, false).issue).toBe(issue);
  });

  it("is happy with one well-lit, centred face at the right distance", () => {
    expect(assess(reading([face()]), OVAL, false)).toEqual({
      issue: null,
      checks: { oneFace: true, distance: true, light: true },
    });
  });

  it("asks for one problem at a time, the most important first", () => {
    expect(assess(reading([face(0.4), face(0.4, 0.3)], 30, 30), OVAL, false).issue).toBe("manyFaces");
    expect(assess(reading([face(0.4, 0.3)], 30, 30), OVAL, false).issue).toBe("offCentre");
  });

  it("marks each check on its own", () => {
    expect(assess(reading([face(0.4)], 40, 40), OVAL, false).checks).toEqual({
      oneFace: true,
      distance: false,
      light: false,
    });
  });

  it("holds on to a face that was aligned and drifts a little (hysteresis)", () => {
    const edge = reading([face(0.58)]);
    expect(assess(edge, OVAL, false).issue).toBe("tooFar");
    expect(assess(edge, OVAL, true).issue).toBeNull();
    expect(assess(reading([face(0.8, 0.16)]), OVAL, true).issue).toBeNull();
    expect(assess(reading([face(0.8, 0.16)]), OVAL, false).issue).toBe("offCentre");
    expect(assess(reading([face()], 65, 65), OVAL, true).issue).toBeNull();
    expect(assess(reading([face()], 65, 65), OVAL, false).issue).toBe("tooDark");
  });

  it("calls a dim face against a bright window backlit, since more light won't fix it", () => {
    expect(assess(reading([face()], 50, 200), OVAL, false).issue).toBe("backlit");
    expect(assess(reading([face()], 50, 200), OVAL, false).checks.light).toBe(false);
    // Dim all round is just dark.
    expect(assess(reading([face()], 50, 60), OVAL, false).issue).toBe("tooDark");
  });

  it("uses the whole frame's light when the face's isn't known", () => {
    expect(assess(reading([face()], null, 30), OVAL, false).issue).toBe("tooDark");
  });
});

describe("GuideTracker", () => {
  it("shows the first instruction at once, and a new one only after it has held", () => {
    const tracker = new GuideTracker(OVAL);
    expect(tracker.update(reading([]), 0).shown).toBe("noFace");
    expect(tracker.update(reading([face(0.4)]), 100).shown).toBe("noFace");
    expect(tracker.update(reading([face(0.4)]), 100 + SWITCH_MS - 1).shown).toBe("noFace");
    expect(tracker.update(reading([face(0.4)]), 100 + SWITCH_MS).shown).toBe("tooFar");
  });

  it("doesn't flicker when the reading wobbles between two answers", () => {
    const tracker = new GuideTracker(OVAL);
    tracker.update(reading([face(0.4)]), 0);
    const shown = new Set<string>();
    for (let t = 80; t < 2000; t += 80) {
      shown.add(tracker.update(reading([face(t % 160 === 0 ? 0.4 : 0.8)]), t).shown);
    }
    expect([...shown]).toEqual(["tooFar"]);
  });

  it("stays ready while an aligned face drifts just past the line it had to cross", () => {
    const tracker = new GuideTracker(OVAL);
    tracker.update(reading([face(0.62)]), 0);
    for (let t = 80; t < 2000; t += 80) {
      expect(tracker.update(reading([face(t % 160 === 0 ? 0.62 : 0.57)]), t).shown).toBe("ready");
    }
  });

  it("fills the hold while the face stays still, and is ready only when full", () => {
    const tracker = new GuideTracker(OVAL);
    let state = tracker.update(reading([face()]), 0);
    expect(state.shown).toBe("ready");
    expect(state.hold).toBe(0);
    state = tracker.update(reading([face()]), HOLD_MS / 2);
    expect(state.hold).toBeCloseTo(0.5);
    expect(state.ready).toBe(false);
    state = tracker.update(reading([face()]), HOLD_MS);
    expect(state.hold).toBe(1);
    expect(state.ready).toBe(true);
  });

  it("starts the hold again when the face jumps", () => {
    const tracker = new GuideTracker(OVAL);
    tracker.update(reading([face()]), 0);
    tracker.update(reading([face()]), 600);
    const jumped = tracker.update(reading([face(0.8, 0.1)]), 680);
    expect(jumped.hold).toBe(0);
    expect(tracker.update(reading([face(0.8, 0.1)]), 680 + HOLD_MS).ready).toBe(true);
  });

  it("isn't ready while the words on screen still say something else", () => {
    const tracker = new GuideTracker(OVAL);
    tracker.update(reading([face(0.4)]), 0);
    for (let t = 80; t <= 1200; t += 80) {
      const state = tracker.update(reading([face()]), t);
      if (state.ready) expect(state.shown).toBe("ready");
    }
  });

  it("forgets everything on reset", () => {
    const tracker = new GuideTracker(OVAL);
    tracker.update(reading([face()]), 0);
    tracker.update(reading([face()]), HOLD_MS);
    tracker.reset();
    const state = tracker.update(reading([]), HOLD_MS + 10);
    expect(state.shown).toBe("noFace");
    expect(state.hold).toBe(0);
  });
});

describe("INSTRUCTION_TEXT", () => {
  it("says each thing the way the spec does", () => {
    expect(INSTRUCTION_TEXT).toEqual({
      noFace: "Position your face inside the frame",
      manyFaces: "Only one person should be visible",
      offCentre: "Center your face",
      tooFar: "Move a little closer",
      tooClose: "Move slightly away",
      tooDark: "Find a little more light",
      backlit: "Turn away from the bright light",
      ready: "Perfect. Hold still",
    });
  });
});
