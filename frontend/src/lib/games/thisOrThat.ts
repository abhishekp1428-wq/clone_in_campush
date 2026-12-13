import type { ThisOrThatOption } from "@/data/duoActivities";
import type { Choice, ConversationStarter, Participant } from "@/types";

/** A card once both picks are revealed. */
export interface HeadlineRow {
  options: readonly [ThisOrThatOption, ThisOrThatOption];
  mine: Choice;
  theirs: Choice;
  /** "I'll defend this" on your pick, and on theirs. */
  mineFlag: boolean;
  theirsFlag: boolean;
}

/** The one thing a finished hand says, and the opener Talk about it puts in the draft. */
interface Headline {
  line: string;
  /** The line's first sentence: a moment's title and a stub read it, where the line's remark would run long. */
  kept: string;
  starter: ConversationStarter;
}

/** An option as it reads mid-sentence ("planning everything"). */
export function optionPhrase(option: ThisOrThatOption): string {
  return option.phrase ?? option.label.toLowerCase();
}

const OF_THEM: Readonly<Record<string, string>> = { you: "they", your: "their", yourself: "themselves" };

/** Phrases speak to you ("your own notes"); in a line about the other person they speak of them. */
const ofThem = (phrase: string): string => phrase.replace(/\b(?:yourself|your|you)\b/g, (word) => OF_THEM[word] ?? word);

/**
 * A side on its own, away from its question ("Steamed momos", where the card
 * says "Steamed"): yours speaks to you, the other person's speaks of them.
 */
export function sideName(option: ThisOrThatOption, whose: Participant): string {
  const phrase = optionPhrase(option);
  const said = whose === "me" ? phrase : ofThem(phrase);
  return said.charAt(0).toUpperCase() + said.slice(1);
}

const other = (choice: Choice): Choice => (choice === 0 ? 1 : 0);

/**
 * The finish's headline: never a count or a score, just the one thing worth
 * saying. In order: a flag on a card you split on ({name}'s first), a rare
 * side you both picked, any side you both picked, or none in common. Null for
 * a hand with no cards.
 */
export function headline(rows: readonly HeadlineRow[], partnerName: string): Headline | null {
  const said = (kept: string, text: string, remark?: string): Headline => {
    const line = remark ? `${kept} ${remark}` : kept;
    return { line, kept, starter: { context: line, text } };
  };

  const theirStand = rows.find((row) => row.theirsFlag && row.mine !== row.theirs);
  if (theirStand) {
    const option = theirStand.options[theirStand.theirs];
    return said(`${partnerName} will die on the hill of ${ofThem(optionPhrase(option))}.`, option.starter);
  }
  const myStand = rows.find((row) => row.mineFlag && row.mine !== row.theirs);
  if (myStand) {
    const option = myStand.options[myStand.mine];
    return said(`You'll die on the hill of ${optionPhrase(option)}.`, option.starter);
  }
  const shared = rows.filter((row) => row.mine === row.theirs);
  const rare = shared.find((row) => row.options[row.mine].rare === true);
  if (rare) {
    const option = rare.options[rare.mine];
    const passed = rare.options[other(rare.mine)];
    return said(`You both picked ${optionPhrase(option)} over ${optionPhrase(passed)}.`, option.starter, "Not everyone does.");
  }
  const [first] = shared;
  if (first) {
    const option = first.options[first.mine];
    return said(`You both picked ${optionPhrase(option)}.`, option.starter);
  }
  const [opening] = rows;
  if (!opening) return null;
  const all = rows.length === 10 ? "all ten" : "every one";
  return said(
    `Different sides on ${all}.`,
    `Make your case for ${optionPhrase(opening.options[opening.theirs])}.`,
    "Plenty to talk about.",
  );
}
