import { describe, expect, it } from "vitest";
import type { TodTurn, TruthOrDareRun } from "@/types";
import { TEXT_MAX, TEXT_MIN, canSend, todState } from "./truth";

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
};
const turn = (number: number, by: "me" | "them", over: Partial<TodTurn> = {}): TodTurn => ({
  number,
  by,
  choice: "truth",
  card: "A test card?",
  outcome: "answered",
  text: "An answer",
  ...over,
});
const run = (over: Partial<TruthOrDareRun>): TruthOrDareRun => ({
  ...base,
  kind: "truth_or_dare",
  turns: [],
  turn: "me",
  turnNumber: 1,
  ...over,
});

describe("Truth or Dare's phases", () => {
  it("is the viewer's pick at the start of their turn", () => {
    expect(todState(run({}))).toEqual({ phase: "pick", turnNumber: 1, current: null });
  });

  it("is the viewer's reply once they've picked", () => {
    const picked = turn(1, "me", { outcome: null, text: null });
    expect(todState(run({ turns: [picked] }))).toEqual({ phase: "reply", turnNumber: 1, current: picked });
  });

  it("waits while it's the other person's turn, picked or not", () => {
    expect(todState(run({ turn: "them", turnNumber: 2, turns: [turn(1, "me")] })).phase).toBe("waiting");
    const theirs = turn(2, "them", { outcome: null, text: null });
    expect(todState(run({ turn: "them", turnNumber: 2, turns: [turn(1, "me"), theirs] }))).toMatchObject({
      phase: "waiting",
      current: theirs,
    });
  });

  it("is finished once all six are in", () => {
    expect(todState(run({ status: "completed", turn: null, turnNumber: 6 })).phase).toBe("finished");
    expect(todState(run({ turn: null, turnNumber: 6 })).phase).toBe("finished");
  });

  it("sends a truth of 3 to 200 characters, trimmed", () => {
    expect([TEXT_MIN, TEXT_MAX]).toEqual([3, 200]);
    expect(canSend("  hi ")).toBe(false);
    expect(canSend(" hey ")).toBe(true);
    expect(canSend("x".repeat(200))).toBe(true);
    expect(canSend("x".repeat(201))).toBe(false);
  });
});
