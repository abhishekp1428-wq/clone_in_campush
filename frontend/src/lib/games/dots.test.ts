import { describe, expect, it } from "vitest";
import type { DotsAndBoxesRun, DotsMove } from "@/types";
import { dotsMoment, dotsMoveLine, dotsStep, dotsTurnLine, lineDots, lineName, linePath, lineTarget } from "./dots";

const NOW = Date.parse("2026-11-21T20:00:00Z");

function run(over: Partial<DotsAndBoxesRun> = {}): DotsAndBoxesRun {
  return {
    id: "dots-1",
    kind: "dots_and_boxes",
    status: "inProgress",
    startedBy: "me",
    startedAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    lines: Array(40).fill(null),
    boxes: Array(16).fill(null),
    moves: [],
    turn: "me",
    score: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

function move(by: DotsMove["by"], at: number, closed: number[] = []): DotsMove {
  return { by, at, madeAt: NOW, closed };
}

describe("Dots & Boxes words and geometry", () => {
  it("maps lines to their row-major dot numbers", () => {
    expect(lineDots(4)).toEqual([6, 7]);
    expect(lineDots(20)).toEqual([1, 6]);
  });

  it("makes paths for across and down lines", () => {
    expect(linePath(0)).toBe("M42 42H96");
    expect(linePath(20)).toBe("M42 42V96");
  });

  it("names empty and owned lines", () => {
    expect(lineName(4, null, "Kavya")).toBe("Line between dot 6 and dot 7");
    expect(lineName(4, "me", "Kavya")).toBe("Line between dot 6 and dot 7, yours");
    expect(lineName(4, "them", "Kavya")).toBe("Line between dot 6 and dot 7, Kavya's");
  });

  it("draws diamond targets around the line and adjacent boxes", () => {
    expect(lineTarget(0)).toBe("42,42 69,15 96,42 69,69");
    expect(lineTarget(20)).toBe("42,42 69,69 42,96 15,69");
  });

  it("steps between neighbouring lines without leaving the board", () => {
    expect(dotsStep(0, "ArrowRight")).toBe(1);
    expect(dotsStep(3, "ArrowRight")).toBeNull();
    expect(dotsStep(0, "ArrowDown")).toBe(20);
    expect(dotsStep(20, "ArrowRight")).toBe(21);
    expect(dotsStep(24, "ArrowDown")).toBe(7);
    expect(dotsStep(4, "ArrowUp")).toBe(20);
    expect(dotsStep(20, "ArrowUp")).toBe(0);
    expect(dotsStep(19, "ArrowDown")).toBeNull();
    expect(dotsStep(20, "ArrowLeft")).toBeNull();
    expect(dotsStep(39, "ArrowRight")).toBeNull();
    expect(dotsStep(0, "Enter")).toBeNull();
  });

  it("words each line, box closure, and the last box", () => {
    expect(dotsMoveLine(move("them", 4), "Kavya", false)).toBe(
      "Kavya drew the line between dot 6 and dot 7.",
    );
    expect(dotsMoveLine(move("me", 4), "Kavya", false)).toBe(
      "You drew the line between dot 6 and dot 7.",
    );
    // Each closing names its line, so two closings in a row are two different sentences.
    expect(dotsMoveLine(move("them", 21, [0]), "Kavya", false)).toBe(
      "Kavya drew the line between dot 2 and dot 7 and closed a box. They go again.",
    );
    expect(dotsMoveLine(move("them", 22, [1]), "Kavya", false)).toBe(
      "Kavya drew the line between dot 3 and dot 8 and closed a box. They go again.",
    );
    expect(dotsMoveLine(move("me", 21, [0]), "Kavya", false)).toBe(
      "You drew the line between dot 2 and dot 7 and closed a box. You go again.",
    );
    expect(dotsMoveLine(move("me", 21, [0, 1]), "Kavya", false)).toBe(
      "You drew the line between dot 2 and dot 7 and closed two boxes. You go again.",
    );
    expect(dotsMoveLine(move("them", 39, [15]), "Kavya", true)).toBe(
      "Kavya closed the last box.",
    );
    expect(dotsMoveLine(move("me", 39, [14, 15]), "Kavya", true)).toBe(
      "You closed the last two boxes.",
    );
  });

  it("words an extra turn truthfully for both players and away states", () => {
    const opts = { partnerName: "Kavya", live: true, left: false, now: NOW };
    expect(
      dotsTurnLine(run({ moves: [move("me", 21, [0])] }), opts),
    ).toEqual({ heading: "Go again.", detail: "You closed a box." });
    expect(
      dotsTurnLine(run({ moves: [move("them", 21, [0])], turn: "them" }), opts),
    ).toEqual({ heading: "Kavya goes again.", detail: "Kavya closed a box." });
    expect(
      dotsTurnLine(
        run({ moves: [move("them", 21, [0])], turn: "them" }),
        { ...opts, live: false },
      ),
    ).toEqual({
      heading: "Kavya goes again.",
      detail: "Kavya closed a box. They go again whenever they're next here.",
    });
    expect(
      dotsTurnLine(run({ moves: [move("them", 0)], turn: "me" }), opts),
    ).toEqual({ heading: "Your move.", detail: "Close a box and you go again." });
    expect(dotsTurnLine(run({ turn: null }), opts)).toEqual({ heading: "", detail: "" });
  });

  it("words the score and winner from the viewer's side", () => {
    expect(dotsMoment(run({ winner: "me", score: { mine: 9, theirs: 7 } }), "Kavya")).toEqual({
      title: "You took it, 9 to 7",
      detail: "All sixteen boxes closed",
    });
    expect(
      dotsMoment(run({ winner: "them", score: { mine: 7, theirs: 9 } }), "Kavya"),
    ).toEqual({ title: "Kavya took it, 9 to 7", detail: "All sixteen boxes closed" });
    expect(
      dotsMoment(run({ winner: "draw", score: { mine: 8, theirs: 8 } }), "Kavya"),
    ).toEqual({ title: "A draw, 8 to 8", detail: "All sixteen boxes closed" });
    expect(dotsMoment(run(), "Kavya")).toEqual({
      title: "You played Dots & Boxes together.",
      detail: "Played together",
    });
  });
});
