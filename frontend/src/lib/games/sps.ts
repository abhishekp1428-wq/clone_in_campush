import type { MomentText } from "@/lib/activities";
import type { SpsRound, StonePaperScissorsRun, Throw } from "@/types";
import { scoreFor } from "./results";

const VERB: Readonly<Record<Throw, string>> = { stone: "breaks", paper: "covers", scissors: "cut" };

/** The three throws, in the order they're offered. */
export const THROWS: readonly Throw[] = ["stone", "paper", "scissors"];

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A throw's name, as its card says it: "Stone". */
export function throwName(value: Throw): string {
  return capitalise(value);
}

/**
 * What happened in a round, as the server decided it: the winning throw
 * first, then who gets the round. A round nobody took is a tie.
 */
export function verdictLine(round: SpsRound, partnerName: string): string {
  if (round.winner === null) return "Same throw. This round doesn't count.";
  const [taken, lost, who] =
    round.winner === "me" ? [round.mine, round.theirs, "you"] : [round.theirs, round.mine, partnerName];
  return `${capitalise(taken)} ${VERB[taken]} ${lost}. Round to ${who}.`;
}

/**
 * The words of a finished match's moment, from the server's result: who took
 * it and the score, winner's number first ("Kavya took it, 3–2"). A match
 * with no result yet claims none.
 */
export function spsMoment(run: StonePaperScissorsRun, partnerName: string): MomentText {
  if (run.winner === null) return { title: "You played Stone Paper Scissors together.", detail: "Played together" };
  const score = scoreFor(run.kind, run.score, run.winner);
  const played = run.rounds.length;
  return {
    title: run.winner === "draw" ? `A draw, ${score}` : `${run.winner === "me" ? "You" : partnerName} took it, ${score}`,
    detail: `${played} ${played === 1 ? "round" : "rounds"}`,
  };
}
