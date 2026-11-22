import type { MomentText } from "@/lib/activities";
import type { BookCricketRun, CricketBall, CricketInnings, CricketResult, Participant } from "@/types";
import { scoreFor } from "./results";

export interface Ball {
  result: CricketResult;
  runs: number;
}

/** What the last digit of a page is worth. Mirrors the server (rules/cricket.py). */
export function ballOf(page: number): Ball {
  const digit = page % 10;
  if (digit === 0) return { result: "out", runs: 0 };
  if (digit === 8) return { result: "noBall", runs: 1 };
  return { result: "runs", runs: digit };
}

export type StampWord = "TWO" | "FOUR" | "SIX" | "NO BALL" | "OUT";

/** The word stamped on a ball. Pages are even, so runs are 2, 4 or 6. */
export function stampWord(ball: Ball): StampWord {
  if (ball.result === "out") return "OUT";
  if (ball.result === "noBall") return "NO BALL";
  if (ball.runs >= 6) return "SIX";
  if (ball.runs >= 4) return "FOUR";
  return "TWO";
}

const SAID: Readonly<Record<StampWord, string>> = {
  TWO: "Two",
  FOUR: "Four",
  SIX: "Six",
  "NO BALL": "No ball",
  OUT: "Out",
};

/** A ball as it's said aloud: "Page 146. Six." From the server's result, never the page's digit. */
export function ballLine(ball: CricketBall): string {
  return `Page ${ball.page}. ${SAID[stampWord(ball)]}.`;
}

/**
 * A ball as it's said when it lands, numbered as the scorecard counts balls.
 * A legal ball (runs, or the out) says its number in the innings: "Ball 4.
 * Page 146. Six." A no-ball isn't a ball, so it takes no number and says the
 * innings' total after it: "Page 58. No ball. Total 9." Every legal ball moves
 * the number on and every no-ball the total, so no two balls in a row say the
 * same words, and a second ball on the same page is still read.
 */
export function ballSaid(innings: CricketInnings, index = innings.balls.length - 1): string {
  const ball = innings.balls[index];
  if (!ball) return "";
  const upTo = innings.balls.slice(0, index + 1);
  if (ball.result === "noBall") {
    const total = upTo.reduce((sum, each) => sum + each.runs, 0);
    return `${ballLine(ball)} Total ${total}.`;
  }
  const number = upTo.filter((each) => each.result !== "noBall").length;
  return `Ball ${number}. ${ballLine(ball)}`;
}

function totalOf(run: BookCricketRun, who: Participant): number {
  return run.innings.find((innings) => innings.batter === who)?.total ?? 0;
}

/** Where the game stands, in a line: first innings, the chase, or the result. */
export function chaseLine(run: BookCricketRun, partnerName: string): string {
  const mine = totalOf(run, "me");
  const theirs = totalOf(run, "them");
  if (run.winner !== null) {
    if (run.winner === "draw") return `A draw, ${mine} all.`;
    const [high, low] = mine >= theirs ? [mine, theirs] : [theirs, mine];
    return `${run.winner === "me" ? "You" : partnerName} won, ${high} to ${low}.`;
  }
  if (run.target === null) {
    return run.batting === "them" ? `${partnerName} is batting first.` : "You're batting first.";
  }
  const chaser = run.batting;
  if (chaser === null) return "The chase is on.";
  const need = Math.max(run.target - totalOf(run, chaser), 0);
  return chaser === "me" ? `You need ${need} to win.` : `${partnerName} needs ${need} to win.`;
}

/**
 * The words of a finished game's moment, from the server's result: who took
 * it and the runs, winner's first ("Kavya took it, 23 to 22"), and the legal
 * balls bowled, as the scorecard counts them. A game with no result (it was
 * ended) claims none.
 */
export function cricketMoment(run: BookCricketRun, partnerName: string): MomentText {
  if (run.winner === null) return { title: "You played Book Cricket together.", detail: "Played together" };
  const score = scoreFor(run.kind, { mine: totalOf(run, "me"), theirs: totalOf(run, "them") }, run.winner);
  const balls = run.innings.reduce((count, innings) => count + innings.legalBalls, 0);
  return {
    title: run.winner === "draw" ? `A draw, ${score}` : `${run.winner === "me" ? "You" : partnerName} took it, ${score}`,
    detail: `${balls} ${balls === 1 ? "ball" : "balls"}`,
  };
}
