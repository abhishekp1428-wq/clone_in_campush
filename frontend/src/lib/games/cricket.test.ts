import { describe, expect, it } from "vitest";
import type { BookCricketRun, CricketInnings } from "@/types";
import { ballOf, chaseLine, stampWord } from "./cricket";

describe("ballOf", () => {
  it("reads the last digit of the page like the server", () => {
    expect(ballOf(10)).toEqual({ result: "out", runs: 0 });
    expect(ballOf(398)).toEqual({ result: "noBall", runs: 1 });
    expect(ballOf(2)).toEqual({ result: "runs", runs: 2 });
    expect(ballOf(124)).toEqual({ result: "runs", runs: 4 });
    expect(ballOf(396)).toEqual({ result: "runs", runs: 6 });
  });
});

describe("stampWord", () => {
  it("words each ball", () => {
    expect(stampWord(ballOf(2))).toBe("TWO");
    expect(stampWord(ballOf(4))).toBe("FOUR");
    expect(stampWord(ballOf(6))).toBe("SIX");
    expect(stampWord(ballOf(8))).toBe("NO BALL");
    expect(stampWord(ballOf(20))).toBe("OUT");
  });
});

function innings(batter: "me" | "them", total: number, done: boolean): CricketInnings {
  return { batter, balls: [], done, legalBalls: 0, out: false, total };
}
function run(over: Partial<BookCricketRun>): BookCricketRun {
  return {
    id: "r", kind: "book_cricket", status: "inProgress", startedBy: "me", startedAt: 0, updatedAt: 0,
    completedAt: null, ended: false, version: 1, moment: null, batting: "me", innings: [], target: null, winner: null,
    ...over,
  };
}

describe("chaseLine", () => {
  it("says who is batting first", () => {
    expect(chaseLine(run({ batting: "me", innings: [innings("me", 0, false)] }), "Kavya")).toBe("You're batting first.");
    expect(chaseLine(run({ batting: "them", innings: [innings("them", 0, false)] }), "Kavya")).toBe("Kavya is batting first.");
  });
  it("says what the chaser still needs", () => {
    const innings2 = [innings("me", 22, true), innings("them", 10, false)];
    expect(chaseLine(run({ batting: "them", innings: innings2, target: 23 }), "Kavya")).toBe("Kavya needs 13 to win.");
    const mine = [innings("them", 22, true), innings("me", 20, false)];
    expect(chaseLine(run({ batting: "me", innings: mine, target: 23 }), "Kavya")).toBe("You need 3 to win.");
  });
  it("needs the whole target before the chase has a ball", () => {
    expect(chaseLine(run({ batting: "them", innings: [innings("me", 22, true)], target: 23 }), "Kavya")).toBe("Kavya needs 23 to win.");
  });
  it("stays neutral when the chase is on but nobody is marked as batting", () => {
    const both = [innings("me", 22, true), innings("them", 10, false)];
    expect(chaseLine(run({ batting: null, innings: both, target: 23 }), "Kavya")).toBe("The chase is on.");
  });
  it("gives the result once it's over", () => {
    const done = [innings("me", 22, true), innings("them", 23, true)];
    expect(chaseLine(run({ batting: null, innings: done, target: 23, winner: "them" }), "Kavya")).toBe("Kavya won, 23 to 22.");
    const mine = [innings("them", 22, true), innings("me", 25, true)];
    expect(chaseLine(run({ batting: null, innings: mine, target: 23, winner: "me" }), "Kavya")).toBe("You won, 25 to 22.");
    const tie = [innings("me", 22, true), innings("them", 22, true)];
    expect(chaseLine(run({ batting: null, innings: tie, target: 23, winner: "draw" }), "Kavya")).toBe("A draw, 22 all.");
  });
});
