import { describe, expect, it } from "vitest";
import type { BookCricketRun, CricketInnings } from "@/types";
import { ballLine, ballOf, ballSaid, chaseLine, cricketMoment, stampWord } from "./cricket";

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

describe("ballSaid", () => {
  const page = (n: number) => ({ page: n, ...ballOf(n) });
  /** An innings of these pages, as the server counts it: every ball but a no-ball is legal. */
  const of = (...pages: number[]): CricketInnings => {
    const balls = pages.map(page);
    return {
      batter: "me",
      balls,
      done: false,
      legalBalls: balls.filter((ball) => ball.result !== "noBall").length,
      out: false,
      total: balls.reduce((sum, ball) => sum + ball.runs, 0),
    };
  };

  it("numbers legal balls only, as the scorecard counts them", () => {
    const after = of(12, 58, 124); // 2, no-ball, 4
    expect(ballSaid(after)).toBe("Ball 2. Page 124. Four.");
    expect(after.legalBalls).toBe(2);
  });

  it("says a no-ball as a no-ball, with no number, and the total after it", () => {
    expect(ballSaid(of(12, 58))).toBe("Page 58. No ball. Total 3.");
    expect(ballSaid(of(58))).toBe("Page 58. No ball. Total 1.");
  });

  it("counts the out ball, as cricket does", () => {
    const after = of(104, 106, 100);
    expect(ballSaid(after)).toBe("Ball 3. Page 100. Out.");
    expect(after.legalBalls).toBe(3);
  });

  it("never says the same words twice in a row, even on the same page", () => {
    const pages = [58, 58, 146, 146, 58, 146, 58, 58, 100];
    const said = pages.map((_, i) => ballSaid(of(...pages.slice(0, i + 1))));
    for (let i = 1; i < said.length; i++) expect(said[i]).not.toBe(said[i - 1]);
    expect(said.slice(0, 4)).toEqual([
      "Page 58. No ball. Total 1.",
      "Page 58. No ball. Total 2.",
      "Ball 1. Page 146. Six.",
      "Ball 2. Page 146. Six.",
    ]);
  });

  it("can say an earlier ball of the innings", () => {
    expect(ballSaid(of(12, 58, 124), 1)).toBe("Page 58. No ball. Total 3.");
    expect(ballSaid(of(12, 58, 124), 0)).toBe("Ball 1. Page 12. Two.");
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

describe("ballLine", () => {
  it("says the page and what the server made of it", () => {
    expect(ballLine({ page: 146, result: "runs", runs: 6 })).toBe("Page 146. Six.");
    expect(ballLine({ page: 124, result: "runs", runs: 4 })).toBe("Page 124. Four.");
    expect(ballLine({ page: 12, result: "runs", runs: 2 })).toBe("Page 12. Two.");
    expect(ballLine({ page: 58, result: "noBall", runs: 1 })).toBe("Page 58. No ball.");
    expect(ballLine({ page: 140, result: "out", runs: 0 })).toBe("Page 140. Out.");
  });
  it("goes by the server's result, not the page's last digit", () => {
    expect(ballLine({ page: 146, result: "out", runs: 0 })).toBe("Page 146. Out.");
  });
});

describe("cricketMoment", () => {
  const ball = (runs: number) => ({ page: 100 + runs, result: "runs" as const, runs });
  const played = (batter: "me" | "them", total: number, balls: number): CricketInnings => ({
    ...innings(batter, total, true),
    balls: Array.from({ length: balls }, () => ball(2)),
    legalBalls: balls,
  });

  it("says you took it, your runs first", () => {
    const over = run({ status: "completed", batting: null, target: 23, winner: "me", innings: [played("them", 22, 6), played("me", 25, 5)] });
    expect(cricketMoment(over, "Kavya")).toEqual({ title: "You took it, 25 to 22", detail: "11 balls" });
  });
  it("says Kavya took it, her runs first", () => {
    const over = run({ status: "completed", batting: null, target: 23, winner: "them", innings: [played("me", 22, 6), played("them", 23, 4)] });
    expect(cricketMoment(over, "Kavya")).toEqual({ title: "Kavya took it, 23 to 22", detail: "10 balls" });
  });
  it("calls a tie a draw, the runs level", () => {
    const over = run({ status: "completed", batting: null, target: 23, winner: "draw", innings: [played("me", 22, 6), played("them", 22, 7)] });
    expect(cricketMoment(over, "Kavya")).toEqual({ title: "A draw, 22 to 22", detail: "13 balls" });
  });
  it("counts legal balls, as the scorecard does: no-balls and the out aren't", () => {
    const noBall = { page: 58, result: "noBall" as const, runs: 1 };
    const out = { page: 140, result: "out" as const, runs: 0 };
    const first: CricketInnings = { ...played("me", 5, 2), balls: [ball(2), noBall, ball(2), out] };
    const over = run({ status: "completed", batting: null, target: 6, winner: "them", innings: [first, played("them", 6, 3)] });
    expect(cricketMoment(over, "Kavya").detail).toBe("5 balls");
  });
  it("says one ball as one", () => {
    const out = { page: 140, result: "out" as const, runs: 0 };
    const first: CricketInnings = { ...played("me", 0, 0), balls: [out], out: true };
    const over = run({ status: "completed", batting: null, target: 1, winner: "them", innings: [first, played("them", 2, 1)] });
    expect(cricketMoment(over, "Kavya").detail).toBe("1 ball");
  });
  it("claims no result for a game that was ended", () => {
    const ended = run({ status: "completed", innings: [played("me", 8, 3)] });
    expect(cricketMoment(ended, "Kavya")).toEqual({ title: "You played Book Cricket together.", detail: "Played together" });
  });
});
