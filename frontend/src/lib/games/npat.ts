import type { MomentText } from "@/lib/activities";
import type { ConversationStarter, NameField, NameFieldResult, NameGameRun, NameRound } from "@/types";
import { scoreFor } from "./results";

/** The four columns of the sheet, in the order they're written. */
export const NAME_FIELDS: readonly NameField[] = ["name", "place", "animal", "thing"];

export const FIELD_LABELS: Readonly<Record<NameField, string>> = {
  name: "Name",
  place: "Place",
  animal: "Animal",
  thing: "Thing",
};

/** What the server gives each of you for an answer you both wrote (backend rules/npat.py). */
const SAME = 5;

/** Compares answers the way the server does, for display only: no accents, no case, no edge spaces. */
export function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

/** An answer you both wrote: which field, in your words. */
export interface SameAnswer {
  field: NameField;
  answer: string;
}

/**
 * Whether you both wrote the same answer for a field. The server decides: only
 * a field it scored 5 for each of you counts, so two matching words that don't
 * start with the letter (0 each) aren't the same answer.
 */
export function isSame(result: NameFieldResult): boolean {
  return result.mineScore === SAME && result.theirsScore === SAME;
}

/** The first row, top to bottom, you both wrote the same: for the line under the totals, the talk and the opener. */
export function sameAnswer(round: NameRound): SameAnswer | null {
  const field = NAME_FIELDS.find((f) => isSame(round.fields[f]));
  return field ? { field, answer: round.fields[field].mine } : null;
}

/** Where the totals stand: "Level.", "You're ahead by 5.", "Kavya's ahead by 5." */
export function leadLine(totals: { mine: number; theirs: number }, partnerName: string): string {
  const gap = totals.mine - totals.theirs;
  if (gap === 0) return "Level.";
  return gap > 0 ? `You're ahead by ${gap}.` : `${partnerName}'s ahead by ${-gap}.`;
}

/**
 * The score after round `n` (1-based). The latest round has the server's own
 * totals; an earlier one, the server's points added up to there.
 */
export function totalsAfter(run: NameGameRun, n: number): { mine: number; theirs: number } {
  if (n >= run.rounds.length) return run.totals;
  const sum = (side: "mineScore" | "theirsScore") =>
    run.rounds.slice(0, n).reduce((total, round) => total + NAME_FIELDS.reduce((s, f) => s + round.fields[f][side], 0), 0);
  return { mine: sum("mineScore"), theirs: sum("theirsScore") };
}

/** The button to talk about it: a thing or an animal takes "the" ("Talk about the Maggi"); a name or a place doesn't. */
export function talkLabel(same: SameAnswer): string {
  return same.field === "thing" || same.field === "animal" ? `Talk about the ${same.answer}` : `Talk about ${same.answer}`;
}

/** The opener an answer you both wrote suggests (never sent on its own). */
export function roundStarter(round: NameRound): ConversationStarter | null {
  const same = sameAnswer(round);
  if (!same) return null;
  return {
    context: `You both wrote ${same.answer} for ${round.letter}.`,
    text: `We both wrote ${same.answer}. What made you think of it?`,
  };
}

/** A finished game's opener: the first answer you both wrote, if there was one. */
export function npatStarter(run: NameGameRun): ConversationStarter | null {
  for (const round of run.rounds) {
    const starter = roundStarter(round);
    if (starter) return starter;
  }
  return null;
}

/** "M", "M and K", "M, K and S". */
function listed(letters: readonly string[]): string {
  if (letters.length <= 1) return letters.join("");
  return `${letters.slice(0, -1).join(", ")} and ${letters[letters.length - 1]}`;
}

/**
 * The words of a finished game's moment, from the server's result: who took
 * it and the totals, winner's first ("Kavya took it, 55 to 40"), and the
 * letters played. A game with no result yet claims none.
 */
export function npatMoment(run: NameGameRun, partnerName: string): MomentText {
  if (run.winner === null) return { title: "You played Name Place Animal Thing together.", detail: "Played together" };
  const score = scoreFor(run.kind, run.totals, run.winner);
  const letters = run.rounds.map((round) => round.letter);
  return {
    title: run.winner === "draw" ? `A draw, ${score}` : `${run.winner === "me" ? "You" : partnerName} took it, ${score}`,
    detail: `${letters.length === 1 ? "Letter" : "Letters"} ${listed(letters)}`,
  };
}
