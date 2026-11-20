import type { BookCricketRun, CricketResult, Participant } from "@/types";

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
