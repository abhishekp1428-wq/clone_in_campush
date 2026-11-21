import { describe, expect, it } from "vitest";
import type { SpsRound, StonePaperScissorsRun } from "@/types";
import { spsMoment, throwName, verdictLine } from "./sps";

describe("verdictLine", () => {
  it("gives the round to you when the server says you took it, your throw first", () => {
    expect(verdictLine({ mine: "paper", theirs: "stone", winner: "me" }, "Kavya")).toBe("Paper covers stone. Round to you.");
    expect(verdictLine({ mine: "stone", theirs: "scissors", winner: "me" }, "Kavya")).toBe(
      "Stone breaks scissors. Round to you.",
    );
    expect(verdictLine({ mine: "scissors", theirs: "paper", winner: "me" }, "Kavya")).toBe("Scissors cut paper. Round to you.");
  });
  it("gives the round to the partner when the server says she took it, her throw first", () => {
    expect(verdictLine({ mine: "stone", theirs: "paper", winner: "them" }, "Kavya")).toBe("Paper covers stone. Round to Kavya.");
    expect(verdictLine({ mine: "paper", theirs: "scissors", winner: "them" }, "Kavya")).toBe(
      "Scissors cut paper. Round to Kavya.",
    );
  });
  it("says a round nobody took doesn't count", () => {
    expect(verdictLine({ mine: "stone", theirs: "stone", winner: null }, "Kavya")).toBe(
      "Same throw. This round doesn't count.",
    );
  });
});

describe("throwName", () => {
  it("names a throw the way its card does", () => {
    expect(throwName("stone")).toBe("Stone");
    expect(throwName("scissors")).toBe("Scissors");
  });
});

function match(over: Partial<StonePaperScissorsRun>): StonePaperScissorsRun {
  return {
    id: "r", kind: "stone_paper_scissors", status: "completed", startedBy: "me", startedAt: 1, updatedAt: 2,
    completedAt: 2, ended: false, version: 9, moment: null, rounds: [], score: { mine: 0, theirs: 0 }, sealed: null,
    partnerThrew: false, winner: null, ...over,
  };
}

const won = (winner: SpsRound["winner"]): SpsRound =>
  winner === "me"
    ? { mine: "paper", theirs: "stone", winner }
    : winner === "them"
      ? { mine: "stone", theirs: "paper", winner }
      : { mine: "stone", theirs: "stone", winner };

describe("spsMoment", () => {
  it("says you took it, your number first", () => {
    const run = match({ winner: "me", score: { mine: 3, theirs: 1 }, rounds: [won("me"), won("them"), won("me"), won("me")] });
    expect(spsMoment(run, "Kavya")).toEqual({ title: "You took it, 3\u20131", detail: "4 rounds" });
  });
  it("says Kavya took it, her number first", () => {
    const rounds = [won("them"), won("me"), won(null), won("them"), won("me"), won("them")];
    const run = match({ winner: "them", score: { mine: 2, theirs: 3 }, rounds });
    expect(spsMoment(run, "Kavya")).toEqual({ title: "Kavya took it, 3\u20132", detail: "6 rounds" });
  });
  it("calls level after the last round a draw", () => {
    const rounds = [won("me"), won("them"), won(null), won(null), won("me"), won(null), won("them"), won(null), won(null)];
    const run = match({ winner: "draw", score: { mine: 2, theirs: 2 }, rounds });
    expect(spsMoment(run, "Kavya")).toEqual({ title: "A draw, 2\u20132", detail: "9 rounds" });
  });
  it("claims no result for a match nobody won", () => {
    const run = match({ winner: null, score: { mine: 1, theirs: 0 }, rounds: [won("me")] });
    expect(spsMoment(run, "Kavya")).toEqual({ title: "You played Stone Paper Scissors together.", detail: "Played together" });
  });
});
