import type { MomentText } from "@/lib/activities";
import type { PetalsGuess, PetalsOffer, PetalsRun } from "@/types";

const LEFT = [
  "All seven petals left",
  "One petal gone, six left",
  "Two petals gone, five left",
  "Three petals gone, four left",
  "Four petals gone, three left",
  "Five petals gone, two left",
  "Six petals gone, one left",
  "No petals left",
] as const;

const REMAINING = ["seven", "six", "five", "four", "three", "two", "one", "no"] as const;

export const PICK_DETAIL = "They'll guess it a letter at a time.";

export function petalsLeftLine(wrong: number): string {
  return LEFT[wrong] ?? "No petals left";
}

export function hintLine(run: PetalsRun, partnerName: string): string {
  const subject = run.setter === "me" ? `Your word for ${partnerName}` : `${partnerName} picked a word for you`;
  const letters = run.pattern?.length ?? run.word?.length ?? 0;
  return `${subject} · ${run.hint ?? ""}, ${letters} letters`;
}

export function offerLine(offer: PetalsOffer): string {
  return `${offer.hint} · ${offer.word.length} letters`;
}

export function offersLabel(partnerName: string): string {
  return `Words for ${partnerName}`;
}

export function pickHeading(partnerName: string): string {
  return `Pick a word for ${partnerName}.`;
}

export function giveLabel(partnerName: string): string {
  return `Give ${partnerName} this word`;
}

export function wordGivenLine(partnerName: string): string {
  return `${partnerName} picked your word.`;
}

export function keyName(letter: string, guess: PetalsGuess | undefined): string {
  if (!guess) return letter;
  return `${letter}, ${guess.hit ? "in the word" : "not in the word"}`;
}

export function petalsGuessLine(guess: PetalsGuess, setter: boolean, wrong: number, partnerName: string): string {
  if (setter) {
    return `${partnerName} tried ${guess.letter}. ${guess.hit ? "It's in your word." : "Not in your word."}`;
  }
  if (guess.hit) return `${guess.letter} is in it.`;
  const petalsLeft = REMAINING[wrong] ?? "no";
  return `No ${guess.letter}. ${petalsLeft.charAt(0).toUpperCase()}${petalsLeft.slice(1)} ${wrong === 6 ? "petal" : "petals"} left.`;
}

export interface PetalsWaitLine {
  heading: string;
  detail: string;
}

export function petalsWaitLine(
  run: PetalsRun,
  { partnerName, live, left }: { partnerName: string; live: boolean; left: boolean },
): PetalsWaitLine {
  if (left) return { heading: `${partnerName} stepped away.`, detail: "The game is saved." };
  if (run.setter === "me") {
    if (live) return { heading: `${partnerName} is guessing…`, detail: "" };
    if (run.guesses.length > 0) return { heading: `${partnerName} guesses whenever they're next here.`, detail: "" };
    return { heading: `${partnerName} hasn't guessed yet.`, detail: "They play whenever they're next here." };
  }
  if (live) return { heading: `${partnerName} is picking your word…`, detail: "" };
  return { heading: `${partnerName} hasn't picked your word yet.`, detail: "" };
}

export function daisyName(wrong: number): string {
  if (wrong <= 0) return "A daisy with all seven petals";
  if (wrong >= 7) return "A bare daisy, all seven petals on the ground";
  const ground = ["", "one", "two", "three", "four", "five", "six"][wrong] ?? String(wrong);
  return `A daisy with ${REMAINING[wrong]} petals left and ${ground} on the ground`;
}

export function blanksName(pattern: readonly (string | null)[]): string {
  return pattern.map((letter) => letter ?? "blank").join(" ");
}

export interface PetalsFinish {
  heading: string;
  stubTitle: string;
  stubLine: string;
}

function guesser(run: PetalsRun): "me" | "them" {
  return run.setter === "me" ? "them" : "me";
}

export function petalsFinish(run: PetalsRun, partnerName: string): PetalsFinish | null {
  if (run.ended || run.status !== "completed" || run.winner === null) return null;
  const found = run.winner === guesser(run);
  const viewerGuessed = guesser(run) === "me";
  const left = 7 - run.wrong;
  if (found) {
    return {
      heading: viewerGuessed ? "You found it." : `${partnerName} found it.`,
      stubTitle: viewerGuessed ? "You won" : `${partnerName} won`,
      stubLine: `Petals · ${left}\u00a0left`,
    };
  }
  return {
    heading: viewerGuessed ? "The petals ran out." : "Your word held.",
    stubTitle: viewerGuessed ? `${partnerName} won` : "You won",
    stubLine: "Petals",
  };
}

export function petalsMoment(run: PetalsRun, partnerName: string): MomentText {
  if (!run.word || run.winner === null) return { title: "You played Petals together.", detail: "Played together" };
  if (run.winner === guesser(run)) {
    return {
      title: guesser(run) === "me" ? `You found ${run.word}` : `${partnerName} found ${run.word}`,
      detail: `${7 - run.wrong} of 7 petals left`,
    };
  }
  return { title: `The petals ran out on ${run.word}`, detail: `${run.guesses.length} letters tried` };
}
