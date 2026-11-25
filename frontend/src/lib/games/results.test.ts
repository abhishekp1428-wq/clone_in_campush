import { describe, expect, it } from "vitest";
import type { LastResult } from "@/types";
import { finishHeading, lastResultLine, playedLine, scoredFinish } from "./results";

const last = (winner: LastResult["winner"], score: LastResult["score"]): LastResult => ({
  winner,
  summary: null,
  score,
  at: 1,
});

describe("lastResultLine", () => {
  it("puts the winner's number first", () => {
    expect(lastResultLine("book_cricket", last("them", { mine: 22, theirs: 23 }), "Kavya")).toBe("Last time: Kavya won, 23 to 22");
    expect(lastResultLine("book_cricket", last("me", { mine: 23, theirs: 22 }), "Kavya")).toBe("Last time: you won, 23 to 22");
    expect(lastResultLine("stone_paper_scissors", last("me", { mine: 3, theirs: 1 }), "Kavya")).toBe("Last time: you won, 3\u20131");
    expect(lastResultLine("stone_paper_scissors", last("them", { mine: 1, theirs: 3 }), "Kavya")).toBe("Last time: Kavya won, 3\u20131");
  });
  it("calls a tie a draw", () => {
    expect(lastResultLine("book_cricket", last("draw", { mine: 22, theirs: 22 }), "Kavya")).toBe("Last time: a draw");
  });
  it("is null when there is nothing to say", () => {
    expect(lastResultLine("book_cricket", null, "Kavya")).toBeNull();
    expect(lastResultLine("this_or_that", last(null, null), "Kavya")).toBeNull();
  });
  it("names the winner alone when there is no score", () => {
    expect(lastResultLine("this_or_that", last("me", null), "Kavya")).toBe("Last time: you won");
    expect(lastResultLine("this_or_that", last("them", null), "Kavya")).toBe("Last time: Kavya won");
  });
});

describe("playedLine", () => {
  it("counts plays", () => {
    expect(playedLine(0)).toBe("Not played yet");
    expect(playedLine(1)).toBe("Played once");
    expect(playedLine(6)).toBe("Played 6 times");
  });
});

describe("finishHeading", () => {
  it("calls the game for whoever the server says took it", () => {
    expect(finishHeading("me", "Kavya")).toBe("You take it.");
    expect(finishHeading("them", "Kavya")).toBe("Kavya takes it.");
    expect(finishHeading("draw", "Kavya")).toBe("Nobody takes it.");
  });
});

describe("scoredFinish", () => {
  it("uses the shared finish words and keeps the winner's score first", () => {
    expect(scoredFinish("dots_and_boxes", "me", { mine: 9, theirs: 7 }, "Kavya")).toEqual({
      heading: "You take it.",
      stubTitle: "You won",
      stubLine: "Dots & Boxes \u00b7 9\u00a0to\u00a07",
    });
    expect(scoredFinish("tic_tac_toe", "them", null, "Kavya")).toEqual({
      heading: "Kavya takes it.",
      stubTitle: "Kavya won",
      stubLine: "Tic-tac-toe",
    });
    expect(scoredFinish("drop_four", "draw", null, "Kavya")).toEqual({
      heading: "Nobody takes it.",
      stubTitle: "A draw",
      stubLine: "Drop Four",
    });
    expect(scoredFinish("dots_and_boxes", "draw", { mine: 8, theirs: 8 }, "Kavya").stubLine).toBe(
      "Dots & Boxes \u00b7 8\u00a0to\u00a08",
    );
    expect(scoredFinish("stone_paper_scissors", "me", { mine: 3, theirs: 1 }, "Kavya").stubLine).toBe(
      "Stone Paper Scissors \u00b7 3\u20131",
    );
  });
});
