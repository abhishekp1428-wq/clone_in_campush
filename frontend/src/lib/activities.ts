// Pure rules for the Duo activities: what a finished run means, and the words of
// the moment and conversation starter it leaves behind. The server picks the
// questions, seals the answers and decides which runs keep a moment (only
// meaningful things: a finished activity, a shared answer, a shared choice).
import {
  CAMPUS_BINGO,
  CAMPUS_MEMORY_PROMPTS,
  GUESS_ME_QUESTIONS,
  HANGOUT_STEPS,
  OUR_QUESTIONS,
  THIS_OR_THAT_QUESTIONS,
  WOULD_YOU_RATHER_QUESTIONS,
  type BingoItem,
  type ChoiceQuestion,
  type GuessMeQuestion,
  type HangoutOption,
  type OurQuestion,
  type ThisOrThatOption,
} from "@/data/duoActivities";
import type {
  CampusBingoRun,
  ChoiceRound,
  ConversationStarter,
  GuessMeRound,
  GuessMeRun,
  HangoutCategory,
  HangoutPicks,
  Movie,
  MusicTrack,
  SongSwapRun,
  ThisOrThatRun,
  TwoTruthsRun,
  WouldYouRatherRun,
} from "@/types";
import { trackById } from "./media";
import { listPhrase } from "./sharedContext";

/** A moment's text, before it gets an id and a time. */
export interface MomentText {
  title: string;
  detail: string;
}

const HANGOUT_CATEGORIES: readonly HangoutCategory[] = ["where", "mood", "when"];

// ------------------------------------------------- This or That / Would You Rather

export type ChoiceGameKind = "this_or_that" | "would_you_rather";
export type ChoiceRun = ThisOrThatRun | WouldYouRatherRun;

const CHOICE_QUESTIONS: Readonly<Record<ChoiceGameKind, readonly ChoiceQuestion[]>> = {
  this_or_that: THIS_OR_THAT_QUESTIONS,
  would_you_rather: WOULD_YOU_RATHER_QUESTIONS,
};

export function choiceQuestion(kind: ChoiceGameKind, id: string): ChoiceQuestion | undefined {
  return CHOICE_QUESTIONS[kind].find((question) => question.id === id);
}

export function thisOrThatQuestion(id: string): ChoiceQuestion | undefined {
  return choiceQuestion("this_or_that", id);
}

export interface RoundView {
  question: ChoiceQuestion;
  mine: string;
  theirs: string;
  /** Mid-sentence forms, e.g. "late-night chai", "planning everything". */
  minePhrase: string;
  theirsPhrase: string;
  same: boolean;
}

/** An option as it reads mid-sentence. */
export function optionPhrase(option: ThisOrThatOption): string {
  return option.phrase ?? option.label.toLowerCase();
}

function describeRound(kind: ChoiceGameKind, round: ChoiceRound): RoundView | null {
  const question = choiceQuestion(kind, round.questionId);
  if (!question) return null;
  const mine = question.options[round.mine];
  const theirs = question.options[round.theirs];
  return {
    question,
    mine: mine.label,
    theirs: theirs.label,
    minePhrase: optionPhrase(mine),
    theirsPhrase: optionPhrase(theirs),
    same: round.mine === round.theirs,
  };
}

export function describeRounds(run: ChoiceRun): RoundView[] {
  return run.rounds
    .map((round) => describeRound(run.kind, round))
    .filter((view): view is RoundView => view !== null);
}

/** "You both picked late-night chai." (`phrase` is the mid-sentence form). */
export function bothPickedLine(phrase: string): string {
  return `You both picked ${phrase}.`;
}

export function choiceMoment(run: ChoiceRun): MomentText {
  const rounds = describeRounds(run);
  const same = rounds.filter((round) => round.same);
  const [first] = same;
  const game = run.kind === "this_or_that" ? "This or That" : "Would You Rather";
  return {
    title: first ? bothPickedLine(first.minePhrase) : `You played ${game} together.`,
    detail:
      same.length === 0
        ? "Different answers on every one"
        : `${same.length} ${same.length === 1 ? "thing" : "things"} in common`,
  };
}

export function choiceStarter(run: ChoiceRun, partnerName: string): ConversationStarter | null {
  const rounds = describeRounds(run);
  const agreed = rounds.find((round) => round.same);
  if (agreed) {
    const option = agreed.question.options.find((o) => o.label === agreed.mine);
    return option ? { context: bothPickedLine(agreed.minePhrase), text: option.starter } : null;
  }
  const [first] = rounds;
  if (!first) return null;
  return {
    context: `You picked ${first.minePhrase}. ${partnerName} picked ${first.theirsPhrase}.`,
    text: `Okay, make your case for ${first.theirsPhrase}.`,
  };
}

// ---------------------------------------------------------------- Two Truths

/** The statements that are true (once the lie is known). */
function truths(run: TwoTruthsRun): string[] {
  return (run.statements ?? []).filter((_, i) => i !== run.lieIndex);
}

export function twoTruthsMoment(run: TwoTruthsRun, partnerName: string): MomentText {
  const [first = ""] = truths(run);
  return {
    title: run.author === "me" ? `${partnerName} learned two truths about you.` : `Two truths about ${partnerName}.`,
    detail: `“${first}”`,
  };
}

export function twoTruthsStarter(run: TwoTruthsRun, partnerName: string): ConversationStarter {
  if (run.author === "me") {
    const found = run.guess !== null && run.guess === run.lieIndex;
    return {
      context: found ? `${partnerName} spotted your lie.` : `${partnerName} didn't spot your lie.`,
      text: "Want the stories behind the true ones?",
    };
  }
  const [first = ""] = truths(run);
  return { context: `True: “${first}”`, text: "Wait, I need the story behind that one." };
}

// ------------------------------------------------------------------ Guess Me

export function guessMeQuestion(id: string): GuessMeQuestion | undefined {
  return GUESS_ME_QUESTIONS.find((question) => question.id === id);
}

export function guessMeMoment(run: GuessMeRun, partnerName: string): MomentText {
  const answers = run.rounds
    .map((round: GuessMeRound) => round.options[round.answer])
    .filter((value): value is string => value !== undefined);
  return {
    title: `You got to know ${partnerName} a little better.`,
    detail: answers.join(" · "),
  };
}

export function guessMeStarter(run: GuessMeRun, partnerName: string): ConversationStarter | null {
  const missed = run.rounds.find((round) => round.guess !== round.answer);
  const round = missed ?? run.rounds[0];
  const answer = round?.options[round.answer];
  if (!answer) return null;
  return missed
    ? { context: `${partnerName} picked ${answer}.`, text: `Okay, I didn't see ${answer} coming. Why that?` }
    : { context: `You guessed ${partnerName} right.`, text: "Am I that easy to read, or are you?" };
}

// ------------------------------------------------ Questions and Campus Memories

export function ourQuestion(id: string): OurQuestion | undefined {
  return OUR_QUESTIONS.find((question) => question.id === id);
}

export function campusMemoryPrompt(id: string): OurQuestion | undefined {
  return CAMPUS_MEMORY_PROMPTS.find((question) => question.id === id);
}

export function ourQuestionsMoment(question: OurQuestion, answeredBefore: number): MomentText {
  return {
    title: answeredBefore === 0 ? "You answered your first question together." : question.text,
    detail: answeredBefore === 0 ? question.text : "You both answered",
  };
}

export function ourQuestionsStarter(question: OurQuestion): ConversationStarter {
  return { context: `You both answered “${question.text}”`, text: question.starter };
}

export function campusMemoryMoment(question: OurQuestion): MomentText {
  return { title: "You shared a campus memory.", detail: question.text };
}

export function campusMemoryStarter(question: OurQuestion): ConversationStarter {
  return { context: `You both answered “${question.text}”`, text: question.starter };
}

// ----------------------------------------------------------- First hangout

export const EMPTY_PICKS: HangoutPicks = { where: [], mood: [], when: [] };

export function hangoutOverlap(mine: HangoutPicks, theirs: HangoutPicks): HangoutPicks {
  const shared = (category: HangoutCategory) =>
    mine[category].filter((value) => theirs[category].includes(value));
  return { where: shared("where"), mood: shared("mood"), when: shared("when") };
}

/** How much of a plan two people agree on: every category, some, or none. */
export type HangoutAgreement = "all" | "some" | "none";

export function hangoutAgreement(overlap: HangoutPicks): HangoutAgreement {
  const agreed = HANGOUT_CATEGORIES.filter((category) => overlap[category].length > 0);
  if (agreed.length === HANGOUT_CATEGORIES.length) return "all";
  return agreed.length > 0 ? "some" : "none";
}

/** One value per category they agree on, e.g. ["Coffee", "Long conversation", "Evening"]. */
export function planHighlights(overlap: HangoutPicks): string[] {
  return (["where", "mood", "when"] as const)
    .map((category) => overlap[category][0])
    .filter((value): value is string => value !== undefined);
}

function whereOption(value: string): HangoutOption | undefined {
  return HANGOUT_STEPS.find((step) => step.category === "where")?.options.find(
    (option) => option.value === value,
  );
}

export function hangoutMoment(overlap: HangoutPicks): MomentText {
  const highlights = planHighlights(overlap);
  const [where] = overlap.where;
  const option = where === undefined ? undefined : whereOption(where);
  return {
    title: option?.phrase ? `You both chose ${option.phrase}.` : "You built a first hangout.",
    detail: highlights.length > 0 ? highlights.join(" · ") : "Different ideas, worth a chat",
  };
}

export function hangoutStarter(overlap: HangoutPicks): ConversationStarter {
  const [where] = overlap.where;
  const option = where === undefined ? undefined : whereOption(where);
  if (option?.phrase && option.starter) {
    return { context: `You both picked ${option.phrase}.`, text: option.starter };
  }
  const highlights = planHighlights(overlap);
  return highlights.length > 0
    ? {
        context: `You both picked ${listPhrase(highlights.map((h) => h.toLowerCase()))}.`,
        text: "So where are we going?",
      }
    : { context: "You had different ideas for a first hangout.", text: "Okay, pitch me yours." };
}

// ------------------------------------------------------------- Campus Bingo

export function bingoItem(id: string): BingoItem | undefined {
  return CAMPUS_BINGO.find((item) => item.id === id);
}

export function bingoOverlap(run: CampusBingoRun): BingoItem[] {
  const mine = new Set(run.mine ?? []);
  const theirs = new Set(run.theirs ?? []);
  return CAMPUS_BINGO.filter((item) => mine.has(item.id) && theirs.has(item.id));
}

export function bingoMoment(shared: readonly BingoItem[]): MomentText {
  return shared.length > 0
    ? {
        title: `You both checked ${shared.length}.`,
        detail: shared.slice(0, 3).map((item) => item.text).join(" · "),
      }
    : { title: "You played Campus Bingo.", detail: "Different campus stories so far" };
}

export function bingoStarter(shared: readonly BingoItem[]): ConversationStarter | null {
  const [first] = shared;
  if (!first) return null;
  return { context: `You both: ${lowerFirst(first.text)}.`, text: first.starter };
}

// ---------------------------------------------------------------- Song swap

export function songSwapMoment(run: SongSwapRun, partnerName: string): MomentText {
  const mine = trackById(run.mine);
  const theirs = trackById(run.theirs);
  return {
    title: "You picked songs for each other.",
    detail:
      mine && theirs
        ? `${theirs.title} for you · ${mine.title} for ${partnerName}`
        : "Your Duo playlist is taking shape",
  };
}

export function songSwapStarter(run: SongSwapRun): ConversationStarter | null {
  const theirs = trackById(run.theirs);
  if (!theirs) return null;
  return {
    context: `They picked ${theirs.title} for you.`,
    text: `Why ${theirs.title}? I want the story.`,
  };
}

export function songLovedMoment(track: MusicTrack): MomentText {
  return { title: `You both loved ${track.title}.`, detail: `${track.artist} · Music Room` };
}

export function songLovedStarter(track: MusicTrack): ConversationStarter {
  return {
    context: `You both liked ${track.title}.`,
    text: "What's the story behind this song for you?",
  };
}

// ---------------------------------------------------------------- Movie pick

export function moviePickedMoment(movie: Movie, together: boolean): MomentText {
  return {
    title: together ? `You both picked ${movie.title}.` : `You chose ${movie.title} together.`,
    detail: `${movie.genre} · Movie Room`,
  };
}

/** After "That scene…" from both of you. */
export function sceneStarter(movie: Movie): ConversationStarter {
  return { context: `You both reacted to ${movie.moment.label}.`, text: movie.moment.starter };
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
