// Pure rules for the Duo activities: what a finished run means, and the words of
// the moment and conversation starter it leaves behind. The server picks the
// questions, seals the answers and decides which runs keep a moment (only
// meaningful things: a finished activity, a shared answer, a shared choice).
import {
  CAMPUS_BINGO,
  CAMPUS_MEMORY_PROMPTS,
  GUESS_ME_QUESTIONS,
  NEVER_HAVE_I_EVER_STATEMENTS,
  WHO_MORE_LIKELY_QUESTIONS,
  HANGOUT_STEPS,
  OUR_QUESTIONS,
  THIS_OR_THAT_QUESTIONS,
  WOULD_YOU_RATHER_QUESTIONS,
  type BingoItem,
  type ChoiceQuestion,
  type GuessMeQuestion,
  type HangoutOption,
  type LikelyQuestion,
  type NeverStatement,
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
  NeverHaveIEverRun,
  NeverRound,
  SongSwapRun,
  ThisOrThatRun,
  TwoTruthsRun,
  WhoMoreLikelyRun,
  WouldYouRatherRun,
} from "@/types";
import { likelyLine } from "./games/likely";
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
    text: `Make your case for ${first.theirsPhrase}.`,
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
    ? { context: `${partnerName} picked ${answer}.`, text: `I didn't see ${answer} coming. Why that?` }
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
    : { context: "You had different ideas for a first hangout.", text: "Go on, pitch me yours." };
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

// ------------------------------------------- Who's More Likely / Never Have I Ever

export function likelyQuestion(id: string): LikelyQuestion | undefined {
  return WHO_MORE_LIKELY_QUESTIONS.find((question) => question.id === id);
}

export function neverStatement(id: string): NeverStatement | undefined {
  return NEVER_HAVE_I_EVER_STATEMENTS.find((statement) => statement.id === id);
}

/**
 * The rounds whose question is still in the content (the server's ids may outlive it).
 * An After Dark pack's cards come with its run instead, and have no starter.
 */
function knownLikely(run: WhoMoreLikelyRun) {
  return run.rounds.flatMap((round) => {
    const own = run.prompts?.[round.questionId];
    const question = own ? { id: round.questionId, prompt: own, starter: "" } : likelyQuestion(round.questionId);
    return question ? [{ round, question }] : [];
  });
}

function knownNever(run: NeverHaveIEverRun) {
  return run.rounds.flatMap((round) => {
    const own = run.prompts?.[round.questionId];
    const statement = own ? { id: round.questionId, text: own, starter: "" } : neverStatement(round.questionId);
    return statement ? [{ round, statement }] : [];
  });
}

export function likelyMoment(run: WhoMoreLikelyRun, partnerName: string): MomentText {
  const rounds = knownLikely(run);
  const same = rounds.filter(({ round }) => round.mine === round.theirs);
  const lead = same[0] ?? rounds[0];
  if (!lead) return { title: "You played Who's More Likely together.", detail: "Played together" };
  return {
    title: likelyLine(lead.round, partnerName),
    detail: `Who's more likely to ${lead.question.prompt} \u00b7 ${same.length} of ${rounds.length} the same`,
  };
}

export function likelyStarter(run: WhoMoreLikelyRun, partnerName: string): ConversationStarter | null {
  const rounds = knownLikely(run);
  const lead = rounds.find(({ round }) => round.mine === round.theirs) ?? rounds[0];
  return lead ? { context: likelyLine(lead.round, partnerName), text: lead.question.starter } : null;
}

/** Who has done it, by name: "You both have", "You have", "Kavya has". */
export function haveSubject(round: NeverRound, partnerName: string): string | null {
  if (round.mine && round.theirs) return "You both have";
  if (round.mine) return "You have";
  if (round.theirs) return `${partnerName} has`;
  return null;
}

/** What a revealed round says, in names: "You both have.", "Kavya has. You haven't." */
export function neverLine(round: NeverRound, partnerName: string): string {
  if (round.mine && round.theirs) return "You both have.";
  if (round.mine) return `You have. ${partnerName} hasn't.`;
  if (round.theirs) return `${partnerName} has. You haven't.`;
  return "Neither of you has.";
}

export function neverMoment(run: NeverHaveIEverRun, partnerName: string): MomentText {
  const rounds = knownNever(run);
  const both = rounds.filter(({ round }) => round.mine && round.theirs);
  const lead = both[0] ?? rounds.find(({ round }) => round.mine || round.theirs);
  if (!lead) {
    // "Neither" only when every round was read and none had a have.
    if (rounds.length === 0 || rounds.length < run.rounds.length) {
      return { title: "You played Never Have I Ever together.", detail: "Played together" };
    }
    return {
      title: "Neither of you has done any of it.",
      detail:
        rounds.length === 1 ? "Neither of you has done that" : `Neither of you has done any of these ${rounds.length}`,
    };
  }
  return {
    title: `${haveSubject(lead.round, partnerName)} ${lead.statement.text}.`,
    detail: `You've both done ${both.length} of ${rounds.length}`,
  };
}

/** The statement's starter asks for the story, so only a statement someone has done gets one. */
export function neverStarter(run: NeverHaveIEverRun, partnerName: string): ConversationStarter | null {
  const rounds = knownNever(run);
  const lead =
    rounds.find(({ round }) => round.mine && round.theirs) ?? rounds.find(({ round }) => round.mine || round.theirs);
  if (!lead) return null;
  return {
    context: `${haveSubject(lead.round, partnerName)} ${lead.statement.text}.`,
    text: lead.statement.starter,
  };
}
