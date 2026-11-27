// Content for the Duo activities. The words live in duoActivities.json, the one
// source both the app and the server read: the server picks questions and
// checks answers against its copy (backend/app/modules/activities/content.json),
// which a test keeps identical to this one. This module gives the JSON its types.
import {
  CAMPUS_RHYTHMS,
  HANGOUTS,
  INTENTS,
  ONBOARDING_INTERESTS,
  ONBOARDING_VIBES,
} from "@/config/onboarding";
import type { HangoutCategory } from "@/types";
import content from "./duoActivities.json";

export interface ThisOrThatOption {
  label: string;
  /** Mid-sentence form when lower-casing the label reads badly ("planning everything"). */
  phrase?: string;
  /** Opener suggested when both people pick this option. */
  starter: string;
}

/** A two-option question: This or That and Would You Rather share the shape. */
export interface ChoiceQuestion {
  id: string;
  prompt: string;
  options: readonly [ThisOrThatOption, ThisOrThatOption];
}

export type ThisOrThatQuestion = ChoiceQuestion;

function choiceQuestions(
  questions: readonly { id: string; prompt: string; options: readonly ThisOrThatOption[] }[],
): ChoiceQuestion[] {
  return questions.map(({ id, prompt, options: [first, second, ...rest] }) => {
    if (!first || !second || rest.length > 0) throw new Error(`${id} needs exactly two options`);
    return { id, prompt, options: [first, second] };
  });
}

export const THIS_OR_THAT_QUESTIONS: readonly ThisOrThatQuestion[] = choiceQuestions(
  content.thisOrThat.questions,
);

export interface OurQuestion {
  id: string;
  text: string;
  /** Opener suggested after both answers are revealed. */
  starter: string;
}

export const OUR_QUESTIONS: readonly OurQuestion[] = content.ourQuestions.questions;

/** Shortest and longest allowed written answer, in characters. */
export const OUR_QUESTION_ANSWER_MIN = content.ourQuestions.answerMin;
export const OUR_QUESTION_ANSWER_LIMIT = content.ourQuestions.answerMax;

export interface HangoutOption {
  value: string;
  /** Mid-sentence form, e.g. "a campus walk" (where-options only). */
  phrase?: string;
  /** Opener suggested when both people pick it (where-options only). */
  starter?: string;
}

export interface HangoutStep {
  category: HangoutCategory;
  title: string;
  options: readonly HangoutOption[];
}

/** Picks allowed per category. */
export const HANGOUT_MAX_PICKS = content.firstHangout.maxPicks;

const HANGOUT_CATEGORIES: readonly HangoutCategory[] = ["where", "mood", "when"];

export const HANGOUT_STEPS: readonly HangoutStep[] = content.firstHangout.steps.map((step) => {
  const category = HANGOUT_CATEGORIES.find((known) => known === step.category);
  if (!category) throw new Error(`Unknown hangout category ${step.category}`);
  return { ...step, category };
});

// ------------------------------------------------------------- Games room

/** Would You Rather: campus-sized dilemmas, both answered, revealed together. */
export const WOULD_YOU_RATHER_QUESTIONS: readonly ChoiceQuestion[] = choiceQuestions(
  content.wouldYouRather.questions,
);

/** The profile answers Guess Me asks about. */
export type GuessMeField = "firstHangout" | "campusRhythm" | "vibes" | "interests" | "intention";

export interface GuessMeQuestion {
  id: string;
  field: GuessMeField;
  /** "{name}" is replaced with the partner's name. */
  prompt: string;
  /** Everything the answer could be (the server draws the wrong options from here). */
  pool: readonly string[];
}

const GUESS_ME_POOLS: Readonly<Record<GuessMeField, readonly string[]>> = {
  firstHangout: HANGOUTS,
  campusRhythm: CAMPUS_RHYTHMS,
  vibes: ONBOARDING_VIBES,
  interests: ONBOARDING_INTERESTS,
  intention: INTENTS.map((intent) => intent.label),
};

const isGuessMeField = (value: string): value is GuessMeField => value in GUESS_ME_POOLS;

export const GUESS_ME_QUESTIONS: readonly GuessMeQuestion[] = content.guessMe.questions.map(
  ({ id, field, prompt }) => {
    if (!isGuessMeField(field)) throw new Error(`Unknown Guess Me field ${field}`);
    return { id, field, prompt, pool: GUESS_ME_POOLS[field] };
  },
);

/** Two Truths: how many statements, and how long each may be (characters). */
export const TWO_TRUTHS_STATEMENTS = content.twoTruths.statements;
export const TWO_TRUTHS_STATEMENT_MIN = content.twoTruths.statementMin;
export const TWO_TRUTHS_STATEMENT_MAX = content.twoTruths.statementMax;

/** Who's More Likely: each of you points at yourself or the other. */
export interface LikelyQuestion {
  id: string;
  /** The rest of "Who's more likely to …": lower case, no full stop. */
  prompt: string;
  /** Opener suggested after the reveal. */
  starter: string;
}

export const WHO_MORE_LIKELY_ROUNDS = content.whoMoreLikely.rounds;
export const WHO_MORE_LIKELY_QUESTIONS: readonly LikelyQuestion[] =
  content.whoMoreLikely.questions;

/** Never Have I Ever: each of you says whether you have. */
export interface NeverStatement {
  id: string;
  /** The rest of "Never have I ever …": lower case, no full stop. */
  text: string;
  /** Opener suggested after the reveal. */
  starter: string;
}

export const NEVER_HAVE_I_EVER_ROUNDS = content.neverHaveIEver.rounds;
export const NEVER_HAVE_I_EVER_STATEMENTS: readonly NeverStatement[] =
  content.neverHaveIEver.statements;

/**
 * Name Place Animal Thing: rounds, the longest answer per field (characters) and
 * the timer (seconds). The server draws the letters and allows its own grace.
 */
export const NAME_GAME_ROUNDS = content.nameGame.rounds;
export const NAME_GAME_FIELD_MAX = content.nameGame.fieldMax;
export const NAME_GAME_SECONDS = content.nameGame.secondsToAnswer;

/** Stone Paper Scissors: round wins that take it, and the most rounds played. */
export const STONE_PAPER_SCISSORS_WINS = content.stonePaperScissors.winsNeeded;
export const STONE_PAPER_SCISSORS_MAX_ROUNDS = content.stonePaperScissors.maxRounds;

/** Book Cricket: legal balls in an innings, and the most balls (no-balls included). */
export const BOOK_CRICKET_LEGAL_BALLS = content.bookCricket.legalBalls;
export const BOOK_CRICKET_MAX_BALLS = content.bookCricket.maxBalls;

/** Petals: wrong guesses before the flower is bare, and offered words. */
export const PETALS_WRONG_LETTERS = content.petals.wrongLetters;
export const PETALS_OFFERS = content.petals.offers;

/** Rough Sketch: drawing limits and the guesser's chances. */
export const ROUGH_SKETCH_GUESSES = content.roughSketch.guesses;
export const ROUGH_SKETCH_MAX_POINTS = content.roughSketch.maxPoints;
export const ROUGH_SKETCH_MAX_COORDINATE = content.roughSketch.maxCoordinate;
export const ROUGH_SKETCH_DRAW_SECONDS = content.roughSketch.drawSeconds;

// ------------------------------------------------------------ Campus room

export interface BingoItem {
  id: string;
  text: string;
  /** Opener when both of you have done it. */
  starter: string;
}

export const CAMPUS_BINGO: readonly BingoItem[] = content.campusBingo.items;

/** Campus Memories: prompts only people from the same campus can really answer. */
export const CAMPUS_MEMORY_PROMPTS: readonly OurQuestion[] = content.campusMemory.questions;

// ------------------------------------------------------------ Movie room

/** Most rounds of "What should we watch?" before you choose together. */
export const MOVIE_PICK_MAX_ROUNDS = content.moviePick.maxRounds;
