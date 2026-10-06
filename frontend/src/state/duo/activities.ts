// Activity runs from the server, merged into one Duo. The server decides every
// answer, reveal and moment; this keeps the runs the viewer has been shown (the
// higher version wins) and, as a run finishes, the words of its moment, the
// conversation starter it suggests, and what it changes in the rooms.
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
  type MomentText,
} from "@/lib/activities";
import { newId } from "@/lib/ids";
import { movieById } from "@/lib/media";
import type {
  ConversationStarter,
  Duo,
  DuoActivityRun,
  QueueItem,
  SharedMoment,
  SongSwapRun,
} from "@/types";
import { roomOf } from "./model";

/** The words of a finished run's moment, as the viewer reads them. */
export function momentText(duo: Duo, run: DuoActivityRun, partnerName: string): MomentText | null {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
      return choiceMoment(run);
    case "two_truths":
      return twoTruthsMoment(run, partnerName);
    case "guess_me":
      return guessMeMoment(run, partnerName);
    case "our_questions": {
      const question = ourQuestion(run.questionId);
      if (!question) return null;
      const before = duo.runs.filter(
        (other) =>
          other.kind === "our_questions" &&
          other.id !== run.id &&
          other.status === "completed" &&
          (other.completedAt ?? 0) < (run.completedAt ?? 0),
      ).length;
      return ourQuestionsMoment(question, before);
    }
    case "campus_memory": {
      const question = campusMemoryPrompt(run.questionId);
      return question ? campusMemoryMoment(question) : null;
    }
    case "first_hangout":
      return run.mine && run.theirs ? hangoutMoment(hangoutOverlap(run.mine, run.theirs)) : null;
    case "campus_bingo":
      return bingoMoment(bingoOverlap(run));
    case "song_swap":
      return songSwapMoment(run, partnerName);
    case "movie_pick": {
      const movie = movieById(run.chosenId);
      return movie ? moviePickedMoment(movie, run.together === true) : null;
    }
  }
}

/** The opener a finished run suggests (never sent on its own). */
export function starterFor(run: DuoActivityRun, partnerName: string): ConversationStarter | null {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
      return choiceStarter(run, partnerName);
    case "two_truths":
      return twoTruthsStarter(run, partnerName);
    case "guess_me":
      return guessMeStarter(run, partnerName);
    case "our_questions": {
      const question = ourQuestion(run.questionId);
      return question ? ourQuestionsStarter(question) : null;
    }
    case "campus_memory": {
      const question = campusMemoryPrompt(run.questionId);
      return question ? campusMemoryStarter(question) : null;
    }
    case "first_hangout":
      return run.mine && run.theirs ? hangoutStarter(hangoutOverlap(run.mine, run.theirs)) : null;
    case "campus_bingo":
      return bingoStarter(bingoOverlap(run));
    case "song_swap":
      return songSwapStarter(run);
    case "movie_pick":
      return null;
  }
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
  return {
    ...duo,
    music: {
      ...duo.music,
      queue: [...duo.music.queue, ...additions],
      currentItemId: duo.music.currentItemId ?? additions[0]?.id ?? null,
    },
  };
}

/** What a finished run changes in the rooms (the first time this device learns of it). */
function roomEffects(duo: Duo, run: DuoActivityRun, now: number): Duo {
  if (run.kind === "song_swap") return queueSwap(duo, run, now);
  if (run.kind === "movie_pick" && run.chosenId) {
    return { ...duo, movie: { ...duo.movie, movieId: run.chosenId, positionMs: 0, sceneDiscussed: false } };
  }
  return duo;
}

/**
 * One run as the server showed it (a response, or a live event). An older copy
 * than the one kept is ignored. When the viewer sees a run finish, it leaves the
 * moment's words (keyed by the server's moment), its starter, and its effect on
 * the rooms.
 */
export function withServerRun(duo: Duo, run: DuoActivityRun, partnerName: string, now: number): Duo {
  const existing = duo.runs.find((known) => known.id === run.id);
  if (existing && existing.version > run.version) return duo;
  let next: Duo = {
    ...duo,
    runs: existing ? duo.runs.map((known) => (known.id === run.id ? run : known)) : [...duo.runs, run],
    lastActivityAt: Math.max(duo.lastActivityAt, run.updatedAt),
  };
  if (run.kind === "first_hangout") {
    if (run.saved) next = { ...next, savedPlanRunId: run.id };
    else if (next.savedPlanRunId === run.id) next = { ...next, savedPlanRunId: null };
  }
  if (run.status !== "completed") return next;

  const firstSight = run.moment !== null && !duo.moments.some((moment) => moment.runId === run.id);
  if (run.moment && firstSight) {
    const text = momentText(next, run, partnerName);
    if (text) {
      const moment: SharedMoment = {
        id: run.moment.id,
        room: roomOf(run.kind),
        type: run.kind,
        runId: run.id,
        createdAt: run.moment.createdAt,
        ...text,
      };
      next = { ...next, moments: [...next.moments, moment] };
    }
    next = roomEffects(next, run, now);
  }
  // A starter only for a finish the viewer witnessed (not for old runs loaded later).
  if (existing && existing.status !== "completed") {
    next = { ...next, starter: starterFor(run, partnerName) ?? next.starter };
  }
  return next;
}

/** The Duo's runs as the server listed them (when the Duo opens). */
export function withServerRuns(
  duo: Duo,
  runs: readonly DuoActivityRun[],
  partnerName: string,
  now: number,
): Duo {
  // Oldest first, so a moment's words can count the runs before it.
  return [...runs]
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .reduce((next, run) => withServerRun(next, run, partnerName, now), duo);
}

/** The run of `kind` the viewer is playing: the open one, else the newest. */
export function currentRun<K extends DuoActivityRun["kind"]>(
  duo: Duo,
  kind: K,
): Extract<DuoActivityRun, { kind: K }> | undefined {
  const runs = duo.runs.filter(
    (run): run is Extract<DuoActivityRun, { kind: K }> => run.kind === kind,
  );
  return (
    runs.find((run) => run.status !== "completed") ??
    [...runs].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  );
}
