import type { ActivityKind, LastResult, Participant } from "@/types";
import { ACTIVITIES } from "@/config/activities";

const NBSP = "\u00a0";

export interface Finish {
  heading: string;
  stubTitle: string;
  stubLine: string;
}

/** A shared result, with the server's winner and score expressed in game words. */
export function scoredFinish(
  kind: ActivityKind,
  winner: Participant | "draw",
  score: { mine: number; theirs: number } | null,
  partnerName: string,
): Finish {
  const stubTitle = winner === "draw" ? "A draw" : winner === "me" ? "You won" : `${partnerName} won`;
  const title = ACTIVITIES[kind].title;
  const stubLine = score === null ? title : `${title} · ${scoreFor(score, winner).replace(/ /g, NBSP)}`;
  return { heading: finishHeading(winner, partnerName), stubTitle, stubLine };
}

/** The winner's number first: "23 to 22". A draw's numbers are level. */
export function scoreFor(score: { mine: number; theirs: number }, winner: "me" | "them" | "draw"): string {
  const [first, second] = winner === "me" ? [score.mine, score.theirs] : [score.theirs, score.mine];
  return `${first} to ${second}`;
}

/** How a finished game is called, by the server's winner: "You take it.", "Kavya takes it.", "Nobody takes it." */
export function finishHeading(winner: Participant | "draw", partnerName: string): string {
  if (winner === "draw") return "Nobody takes it.";
  return winner === "me" ? "You take it." : `${partnerName} takes it.`;
}

/**
 * "Last time: Kavya won, 23 to 22". Without a score it says only who won. A game
 * nobody wins says the server's line ("Last time: 212 m together" for Swim Team).
 */
export function lastResultLine(last: LastResult | null, partnerName: string): string | null {
  if (!last) return null;
  if (last.winner === null) return last.summary ? `Last time: ${last.summary}` : null;
  if (last.winner === "draw") return "Last time: a draw";
  const who = last.winner === "me" ? "you" : partnerName;
  const score = last.score ? `, ${scoreFor(last.score, last.winner)}` : "";
  return `Last time: ${who} won${score}`;
}

export function playedLine(played: number): string {
  if (played <= 0) return "Not played yet";
  if (played === 1) return "Played once";
  return `Played ${played} times`;
}
