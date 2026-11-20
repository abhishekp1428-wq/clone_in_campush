import type { ActivityKind, LastResult } from "@/types";

/** The winner's number first: "23 to 22", or "3\u20131" for Stone Paper Scissors. A draw's numbers are level. */
export function scoreFor(
  kind: ActivityKind,
  score: { mine: number; theirs: number },
  winner: "me" | "them" | "draw",
): string {
  const [first, second] = winner === "me" ? [score.mine, score.theirs] : [score.theirs, score.mine];
  return kind === "stone_paper_scissors" ? `${first}\u2013${second}` : `${first} to ${second}`;
}

/** "Last time: Kavya won, 23 to 22". Without a score it says only who won. */
export function lastResultLine(kind: ActivityKind, last: LastResult | null, partnerName: string): string | null {
  if (!last || last.winner === null) return null;
  if (last.winner === "draw") return "Last time: a draw";
  const who = last.winner === "me" ? "you" : partnerName;
  const score = last.score ? `, ${scoreFor(kind, last.score, last.winner)}` : "";
  return `Last time: ${who} won${score}`;
}

export function playedLine(played: number): string {
  if (played <= 0) return "Not played yet";
  if (played === 1) return "Played once";
  return `Played ${played} times`;
}
