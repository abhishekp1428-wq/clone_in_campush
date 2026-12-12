import type { Choice, ConversationStarter } from "@/types";

/** One side of a This or That card, as the finish reads it. */
export interface HeadlineOption {
  label: string;
  /** How it reads mid-sentence ("planning everything"); else the label, lower-cased. */
  phrase?: string;
  /** An editor's mark: few people pick this side. */
  rare?: boolean;
  /** The opener this side suggests. */
  starter: string;
}

/** A card once both picks are revealed. */
export interface HeadlineRow {
  options: readonly [HeadlineOption, HeadlineOption];
  mine: Choice;
  theirs: Choice;
  /** "I'll defend this" on your pick, and on theirs. */
  mineFlag: boolean;
  theirsFlag: boolean;
}

/** The one thing a finished hand says, and the opener Talk about it puts in the draft. */
export interface Headline {
  line: string;
  starter: ConversationStarter;
}

const phraseOf = (option: HeadlineOption): string => option.phrase ?? option.label.toLowerCase();

const other = (choice: Choice): Choice => (choice === 0 ? 1 : 0);

/**
 * The finish's headline: never a count or a score, just the one thing worth
 * saying. In order: a flag on a card you split on ({name}'s first), a rare
 * side you both picked, any side you both picked, or none in common. Null for
 * a hand with no cards.
 */
export function headline(rows: readonly HeadlineRow[], partnerName: string): Headline | null {
  const said = (line: string, text: string): Headline => ({ line, starter: { context: line, text } });

  const theirStand = rows.find((row) => row.theirsFlag && row.mine !== row.theirs);
  if (theirStand) {
    const option = theirStand.options[theirStand.theirs];
    return said(`${partnerName} will die on the hill of ${phraseOf(option)}.`, option.starter);
  }
  const myStand = rows.find((row) => row.mineFlag && row.mine !== row.theirs);
  if (myStand) {
    const option = myStand.options[myStand.mine];
    return said(`You'll die on the hill of ${phraseOf(option)}.`, option.starter);
  }
  const shared = rows.filter((row) => row.mine === row.theirs);
  const rare = shared.find((row) => row.options[row.mine].rare === true);
  if (rare) {
    const option = rare.options[rare.mine];
    const passed = rare.options[other(rare.mine)];
    return said(`You both picked ${phraseOf(option)} over ${phraseOf(passed)}. Not everyone does.`, option.starter);
  }
  const [first] = shared;
  if (first) {
    const option = first.options[first.mine];
    return said(`You both picked ${phraseOf(option)}.`, option.starter);
  }
  const [opening] = rows;
  if (!opening) return null;
  const all = rows.length === 10 ? "all ten" : "every one";
  return said(
    `Different sides on ${all}. Plenty to talk about.`,
    `Make your case for ${phraseOf(opening.options[opening.theirs])}.`,
  );
}
