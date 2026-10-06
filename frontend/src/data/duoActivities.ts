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

/** Questions per This or That session. */
export const THIS_OR_THAT_ROUNDS = content.thisOrThat.rounds;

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

/** Questions per Would You Rather session. */
export const WOULD_YOU_RATHER_ROUNDS = content.wouldYouRather.rounds;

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

/** Questions per Guess Me session, and options per question. */
export const GUESS_ME_ROUNDS = content.guessMe.rounds;
export const GUESS_ME_OPTIONS = content.guessMe.options;

/** Two Truths: how many statements, and how long each may be (characters). */
export const TWO_TRUTHS_STATEMENTS = content.twoTruths.statements;
export const TWO_TRUTHS_STATEMENT_MIN = content.twoTruths.statementMin;
export const TWO_TRUTHS_STATEMENT_MAX = content.twoTruths.statementMax;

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

// ------------------------------------------------------- Music and movie rooms

/** Songs a Song Swap may pick, and films a movie pick may offer (the demo catalogue's ids). */
export const SONG_SWAP_TRACK_IDS: readonly string[] = content.songSwap.trackIds;
export const MOVIE_PICK_MOVIE_IDS: readonly string[] = content.moviePick.movieIds;
/** Most rounds of "What should we watch?" before you choose together. */
export const MOVIE_PICK_MAX_ROUNDS = content.moviePick.maxRounds;
