// Content for the Duo activities that the whole app uses: sizes, limits, the
// hangout steps and the small decks. The words live in duoActivities.json, and
// the four big question decks in decks/ (see decks.ts); together they are the one
// package the server reads too: the server picks questions and checks answers
// against its copy (backend/app/modules/activities/content.json), which a test
// keeps equal to these files joined. This module gives the JSON its types.
import {
  CAMPUS_RHYTHMS,
  HANGOUTS,
  INTENTS,
  ONBOARDING_INTERESTS,
  ONBOARDING_VIBES,
} from "@/config/onboarding";
import type { HangoutCategory } from "@/types";
import content from "./duoActivities.json";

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

/**
 * Name Place Animal Thing: rounds, the longest answer per field (characters) and
 * the timer (seconds). The server draws the letters and allows its own grace.
 */
export const NAME_GAME_ROUNDS = content.nameGame.rounds;
export const NAME_GAME_FIELD_MAX = content.nameGame.fieldMax;
export const NAME_GAME_SECONDS = content.nameGame.secondsToAnswer;

/** Book Cricket: legal balls in an innings. */
export const BOOK_CRICKET_LEGAL_BALLS = content.bookCricket.legalBalls;

/** Rough Sketch: drawing limits and the guesser's chances. */
export const ROUGH_SKETCH_GUESSES = content.roughSketch.guesses;
export const ROUGH_SKETCH_MAX_POINTS = content.roughSketch.maxPoints;
export const ROUGH_SKETCH_MAX_COORDINATE = content.roughSketch.maxCoordinate;
export const ROUGH_SKETCH_DRAW_SECONDS = content.roughSketch.drawSeconds;

// ------------------------------------------------------------ Campus room

/** Campus Memories: prompts only people from the same campus can really answer. */
export const CAMPUS_MEMORY_PROMPTS: readonly OurQuestion[] = content.campusMemory.questions;

// ------------------------------------------------------------ Movie room

/** Most rounds of "What should we watch?" before you choose together. */
export const MOVIE_PICK_MAX_ROUNDS = content.moviePick.maxRounds;
