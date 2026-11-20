import type { Throw } from "@/types";

const BEATS: Readonly<Record<Throw, Throw>> = { stone: "scissors", paper: "stone", scissors: "paper" };

const VERB: Readonly<Record<Throw, string>> = { stone: "breaks", paper: "covers", scissors: "cut" };

/** Whether throw `a` wins against throw `b`. */
export function beats(a: Throw, b: Throw): boolean {
  return BEATS[a] === b;
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** What happened in a round: the winning throw first, then who gets the round. */
export function verdictLine(mine: Throw, theirs: Throw, partnerName: string): string {
  if (mine === theirs) return "Same throw. This round doesn't count.";
  const [winner, loser, who] = beats(mine, theirs) ? [mine, theirs, "you"] : [theirs, mine, partnerName];
  return `${capitalise(winner)} ${VERB[winner]} ${loser}. Round to ${who}.`;
}
