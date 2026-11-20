import { describe, expect, it } from "vitest";
import type { LastResult } from "@/types";
import { lastResultLine, playedLine } from "./results";

const last = (winner: LastResult["winner"], summary: string | null): LastResult => ({ winner, summary, at: 1 });

describe("lastResultLine", () => {
  it("puts the winner's score first", () => {
    expect(lastResultLine("book_cricket", last("them", "22 to 23"), "Kavya")).toBe("Last time: Kavya won, 23 to 22");
    expect(lastResultLine("book_cricket", last("me", "23 to 22"), "Kavya")).toBe("Last time: you won, 23 to 22");
    expect(lastResultLine("stone_paper_scissors", last("me", "3\u20131"), "Kavya")).toBe("Last time: you won, 3\u20131");
    expect(lastResultLine("stone_paper_scissors", last("them", "1\u20133"), "Kavya")).toBe("Last time: Kavya won, 3\u20131");
  });
  it("calls a tie a draw", () => {
    expect(lastResultLine("book_cricket", last("draw", "22 to 22"), "Kavya")).toBe("Last time: a draw");
  });
  it("is null when there is nothing to say", () => {
    expect(lastResultLine("book_cricket", null, "Kavya")).toBeNull();
    expect(lastResultLine("this_or_that", last(null, null), "Kavya")).toBeNull();
  });
  it("names the winner alone when there is no score", () => {
    expect(lastResultLine("this_or_that", last("me", null), "Kavya")).toBe("Last time: you won");
  });
});

describe("playedLine", () => {
  it("counts plays", () => {
    expect(playedLine(0)).toBe("Not played yet");
    expect(playedLine(1)).toBe("Played once");
    expect(playedLine(6)).toBe("Played 6 times");
  });
});
