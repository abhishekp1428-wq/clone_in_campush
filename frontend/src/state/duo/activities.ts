// Activity runs, as pure transitions on one Duo. Each activity follows the same
// loop: start → both answer (the partner's side may arrive later) → reveal →
// complete, which keeps a shared moment and may leave a conversation starter.
import {
  bingoMoment,
  bingoOverlap,
  bingoStarter,
  campusMemoryMoment,
  campusMemoryPrompt,
  campusMemoryStarter,
  choiceMoment,
  choiceStarter,
  guessMeMoment,
  guessMeStarter,
  hangoutMoment,
  hangoutOverlap,
  hangoutStarter,
  moviePickedMoment,
  ourQuestion,
  ourQuestionsMoment,
  ourQuestionsStarter,
  songSwapMoment,
  songSwapStarter,
  twoTruthsMoment,
  twoTruthsStarter,
  type ChoiceGameKind,
  type ChoiceRun,
} from "@/lib/activities";
import { newId } from "@/lib/ids";
import { movieById } from "@/lib/media";
import type { PartnerAnswer, PartnerTwoTruths } from "@/services/duo/DuoPartnerService";
import type {
  CampusBingoRun,
  CampusMemoryRun,
  ChoiceRound,
  Duo,
  DuoActivityRun,
  FirstHangoutRun,
  GuessMeRound,
  GuessMeRun,
  HangoutPicks,
  MoviePickRound,
  MoviePickRun,
  OurQuestionsRun,
  QueueItem,
  SongSwapRun,
  TwoTruthsRun,
} from "@/types";
import { roomOf, withMoment, withRun } from "./model";

const base = (prefix: string, now: number) => ({
  id: newId(prefix, now),
  startedAt: now,
  updatedAt: now,
  completedAt: null,
});

function openRun<T extends DuoActivityRun>(
  duo: Duo,
  guard: (run: DuoActivityRun) => run is T,
): T | undefined {
  return duo.runs.find((run): run is T => guard(run) && run.status === "inProgress");
}

function findRun<T extends DuoActivityRun>(
  duo: Duo,
  runId: string,
  guard: (run: DuoActivityRun) => run is T,
): T | undefined {
  return duo.runs.find((run): run is T => run.id === runId && guard(run));
}

// ----------------------------------------------- This or That / Would You Rather

const isChoiceRun =
  (kind: ChoiceGameKind) =>
  (run: DuoActivityRun): run is ChoiceRun =>
    run.kind === kind;

/** Starts a This or That / Would You Rather session, or resumes the open one. */
export function startChoice(
  duo: Duo,
  kind: ChoiceGameKind,
  questionIds: string[],
  now: number,
): { duo: Duo; runId: string } {
  const open = openRun(duo, isChoiceRun(kind));
  if (open) return { duo, runId: open.id };
  const run: ChoiceRun =
    kind === "this_or_that"
      ? { kind, ...base("tt", now), status: "inProgress", questionIds, rounds: [] }
      : { kind, ...base("wyr", now), status: "inProgress", questionIds, rounds: [] };
  return { duo: withRun(duo, run, now), runId: run.id };
}

/** Records one answer (with the partner's); the last one completes the session. */
export function answerChoice(
  duo: Duo,
  kind: ChoiceGameKind,
  runId: string,
  round: ChoiceRound,
  partnerName: string,
  now: number,
): Duo {
  const run = findRun(duo, runId, isChoiceRun(kind));
  if (!run || run.status !== "inProgress") return duo;
  if (run.rounds.some((r) => r.questionId === round.questionId)) return duo;
  const rounds = [...run.rounds, round];
  const done = rounds.length >= run.questionIds.length;
  const updated: ChoiceRun = {
    ...run,
    rounds,
    updatedAt: now,
    status: done ? "completed" : "inProgress",
    completedAt: done ? now : null,
  };
  let next = withRun(duo, updated, now);
  if (done) {
    const same = updated.rounds.some((r) => r.mine === r.theirs);
    // A session with nothing in common is still worth keeping if it's the first.
    const firstOfKind = !duo.runs.some((r) => r.kind === kind && r.status === "completed");
    if (same || firstOfKind) {
      next = withMoment(next, { room: "games", type: kind, runId, ...choiceMoment(updated) }, now);
    }
    next = { ...next, starter: choiceStarter(updated, partnerName) };
  }
  return next;
}

// -------------------------------------------------------------- Two Truths

const isTwoTruths = (run: DuoActivityRun): run is TwoTruthsRun => run.kind === "two_truths";

export function startTwoTruths(
  duo: Duo,
  truths: PartnerTwoTruths,
  now: number,
): { duo: Duo; runId: string } {
  const open = openRun(duo, isTwoTruths);
  if (open) return { duo, runId: open.id };
  const run: TwoTruthsRun = {
    kind: "two_truths",
    ...base("2t", now),
    status: "inProgress",
    statements: truths.statements,
    lieIndex: truths.lieIndex,
    guess: null,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function guessTwoTruths(
  duo: Duo,
  runId: string,
  guess: number,
  partnerName: string,
  now: number,
): Duo {
  const run = findRun(duo, runId, isTwoTruths);
  if (!run || run.status !== "inProgress") return duo;
  const updated: TwoTruthsRun = { ...run, guess, status: "completed", completedAt: now, updatedAt: now };
  const next = withMoment(
    withRun(duo, updated, now),
    { room: "games", type: "two_truths", runId, ...twoTruthsMoment(updated, partnerName) },
    now,
  );
  return { ...next, starter: twoTruthsStarter(updated) };
}

// ----------------------------------------------------------------- Guess Me

const isGuessMe = (run: DuoActivityRun): run is GuessMeRun => run.kind === "guess_me";

export function startGuessMe(
  duo: Duo,
  questionIds: string[],
  now: number,
): { duo: Duo; runId: string } {
  const open = openRun(duo, isGuessMe);
  if (open) return { duo, runId: open.id };
  const run: GuessMeRun = {
    kind: "guess_me",
    ...base("gm", now),
    status: "inProgress",
    questionIds,
    rounds: [],
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function answerGuessMe(
  duo: Duo,
  runId: string,
  round: GuessMeRound,
  partnerName: string,
  now: number,
): Duo {
  const run = findRun(duo, runId, isGuessMe);
  if (!run || run.status !== "inProgress") return duo;
  if (run.rounds.some((r) => r.questionId === round.questionId)) return duo;
  const rounds = [...run.rounds, round];
  const done = rounds.length >= run.questionIds.length;
  const updated: GuessMeRun = {
    ...run,
    rounds,
    updatedAt: now,
    status: done ? "completed" : "inProgress",
    completedAt: done ? now : null,
  };
  let next = withRun(duo, updated, now);
  if (done) {
    next = withMoment(
      next,
      { room: "games", type: "guess_me", runId, ...guessMeMoment(updated, partnerName) },
      now,
    );
    next = { ...next, starter: guessMeStarter(updated, partnerName) };
  }
  return next;
}

// ------------------------------------------------ Answers the partner may send later

function timing<T>(partner: PartnerAnswer<T>, now: number) {
  const later = partner.delayMs > 0;
  return {
    status: later ? ("waitingForPartner" as const) : ("readyToReveal" as const),
    partnerDueAt: later ? now + partner.delayMs : null,
    partnerAnsweredAt: later ? null : now,
  };
}

export function lockOurQuestion(
  duo: Duo,
  questionId: string,
  mine: string,
  partner: PartnerAnswer<string>,
  now: number,
): { duo: Duo; runId: string } {
  const run: OurQuestionsRun = {
    kind: "our_questions",
    ...base("oq", now),
    ...timing(partner, now),
    questionId,
    mine,
    theirs: partner.value,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function lockCampusMemory(
  duo: Duo,
  questionId: string,
  mine: string,
  partner: PartnerAnswer<string>,
  now: number,
): { duo: Duo; runId: string } {
  const run: CampusMemoryRun = {
    kind: "campus_memory",
    ...base("cm", now),
    ...timing(partner, now),
    questionId,
    mine,
    theirs: partner.value,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function lockHangout(
  duo: Duo,
  mine: HangoutPicks,
  partner: PartnerAnswer<HangoutPicks>,
  now: number,
): { duo: Duo; runId: string } {
  const run: FirstHangoutRun = {
    kind: "first_hangout",
    ...base("fh", now),
    ...timing(partner, now),
    mine,
    theirs: partner.value,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function lockBingo(
  duo: Duo,
  mine: string[],
  partner: PartnerAnswer<string[]>,
  now: number,
): { duo: Duo; runId: string } {
  const run: CampusBingoRun = {
    kind: "campus_bingo",
    ...base("bg", now),
    ...timing(partner, now),
    mine,
    theirs: partner.value,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

export function lockSongSwap(
  duo: Duo,
  mine: string,
  partner: PartnerAnswer<string>,
  now: number,
): { duo: Duo; runId: string } {
  const run: SongSwapRun = {
    kind: "song_swap",
    ...base("ss", now),
    ...timing(partner, now),
    mine,
    theirs: partner.value,
  };
  return { duo: withRun(duo, run, now), runId: run.id };
}

/** Both songs of a swap join the queue: yours for them, theirs for you. */
function queueSwap(duo: Duo, run: SongSwapRun, now: number): Duo {
  const queued = new Set(duo.music.queue.map((item) => item.trackId));
  const additions: QueueItem[] = [];
  const add = (trackId: string | null, addedBy: QueueItem["addedBy"]) => {
    if (!trackId || queued.has(trackId)) return;
    queued.add(trackId);
    additions.push({ id: newId("q", now), trackId, addedBy, addedAt: now });
  };
  add(run.mine, "me");
  add(run.theirs, "them");
  if (additions.length === 0) return duo;
  const queue = [...duo.music.queue, ...additions];
  return {
    ...duo,
    music: {
      ...duo.music,
      queue,
      currentItemId: duo.music.currentItemId ?? additions[0]?.id ?? null,
    },
  };
}

/** Reveals both answers, completing the run; keeps the moment and a starter. */
export function reveal(duo: Duo, runId: string, now: number, partnerName: string): Duo {
  const run = duo.runs.find((r) => r.id === runId);
  if (!run || run.status !== "readyToReveal") return duo;
  const done = { status: "completed" as const, completedAt: now, updatedAt: now };
  const room = roomOf(run.kind);

  switch (run.kind) {
    case "our_questions": {
      const question = ourQuestion(run.questionId);
      const answeredBefore = duo.runs.filter(
        (r) => r.kind === "our_questions" && r.status === "completed",
      ).length;
      let next = withRun(duo, { ...run, ...done }, now);
      if (question) {
        next = withMoment(
          next,
          { room, type: run.kind, runId, ...ourQuestionsMoment(question, answeredBefore) },
          now,
        );
        next = { ...next, starter: ourQuestionsStarter(question) };
      }
      return next;
    }
    case "campus_memory": {
      const question = campusMemoryPrompt(run.questionId);
      let next = withRun(duo, { ...run, ...done }, now);
      if (question) {
        next = withMoment(next, { room, type: run.kind, runId, ...campusMemoryMoment(question) }, now);
        next = { ...next, starter: campusMemoryStarter(question) };
      }
      return next;
    }
    case "first_hangout": {
      if (!run.theirs) return duo;
      const overlap = hangoutOverlap(run.mine, run.theirs);
      const next = withMoment(
        withRun(duo, { ...run, ...done }, now),
        { room, type: run.kind, runId, ...hangoutMoment(overlap) },
        now,
      );
      return { ...next, starter: hangoutStarter(overlap) };
    }
    case "campus_bingo": {
      const completed: CampusBingoRun = { ...run, ...done };
      const shared = bingoOverlap(completed);
      let next = withRun(duo, completed, now);
      next = withMoment(next, { room, type: run.kind, runId, ...bingoMoment(shared) }, now);
      return { ...next, starter: bingoStarter(shared) ?? next.starter };
    }
    case "song_swap": {
      const completed: SongSwapRun = { ...run, ...done };
      let next = queueSwap(withRun(duo, completed, now), completed, now);
      next = withMoment(
        next,
        { room, type: run.kind, runId, ...songSwapMoment(completed, partnerName) },
        now,
      );
      return { ...next, starter: songSwapStarter(completed) ?? next.starter };
    }
    default:
      return duo;
  }
}

/** Pins a revealed first-hangout plan to the top of the Duo. */
export function savePlan(duo: Duo, runId: string): Duo {
  return duo.savedPlanRunId === runId ? duo : { ...duo, savedPlanRunId: runId };
}

// ------------------------------------------------------ What should we watch?

const isMoviePick = (run: DuoActivityRun): run is MoviePickRun => run.kind === "movie_pick";

function chooseMovieOn(duo: Duo, run: MoviePickRun, movieId: string, together: boolean, now: number): Duo {
  const completed: MoviePickRun = { ...run, chosenId: movieId, status: "completed", completedAt: now, updatedAt: now };
  let next = withRun(duo, completed, now);
  next = {
    ...next,
    movie: { ...next.movie, movieId, positionMs: 0, sceneDiscussed: false },
  };
  const movie = movieById(movieId);
  if (movie) {
    next = withMoment(
      next,
      { room: "movie", type: "movie_pick", runId: run.id, ...moviePickedMoment(movie, together) },
      now,
    );
  }
  return next;
}

/**
 * Records one round of picks. Both picks stay on screen for the reveal; the
 * film is only set when the two of you settle on it (`chooseMovie`).
 */
export function addMoviePickRound(
  duo: Duo,
  round: MoviePickRound,
  now: number,
): { duo: Duo; runId: string } {
  const open = openRun(duo, isMoviePick);
  const run: MoviePickRun = open
    ? { ...open, rounds: [...open.rounds, round], updatedAt: now }
    : { kind: "movie_pick", ...base("mp", now), status: "inProgress", rounds: [round], chosenId: null };
  return { duo: withRun(duo, run, now), runId: run.id };
}

/** Settles on a film: the one you both picked, or the one you chose together. */
export function chooseMovie(
  duo: Duo,
  runId: string,
  movieId: string,
  together: boolean,
  now: number,
): Duo {
  const run = findRun(duo, runId, isMoviePick);
  if (!run || run.status !== "inProgress") return duo;
  return chooseMovieOn(duo, run, movieId, together, now);
}
