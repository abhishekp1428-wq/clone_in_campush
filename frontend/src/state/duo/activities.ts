// Activity runs from the server, merged into one Duo. The server decides every
// answer, reveal and moment, and what a run changes in the rooms (a song swap's
// queue, the chosen film); this keeps the runs the viewer has been shown (the
// higher version wins) and, as a run finishes, the words of its moment and the
// conversation starter it suggests.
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
  likelyMoment,
  likelyStarter,
  neverMoment,
  neverStarter,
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
import { npatMoment, npatStarter } from "@/lib/games/npat";
import { spsMoment } from "@/lib/games/sps";
import { cricketMoment } from "@/lib/games/cricket";
import { tttMoment } from "@/lib/games/ttt";
import { chessMoment, ludoMoment, quizMoment, wordMoment } from "@/lib/games/deskGames";
import { dotsMoment } from "@/lib/games/dots";
import { dropFourMoment } from "@/lib/games/dropFour";
import { petalsMoment } from "@/lib/games/petals";
import { sketchMoment } from "@/lib/games/sketch";
import { movieById } from "@/lib/media";
import type {
  ConversationStarter,
  Duo,
  DuoActivityRun,
  SharedMoment,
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
    case "who_more_likely":
      return likelyMoment(run, partnerName);
    case "never_have_i_ever":
      return neverMoment(run, partnerName);
    // After dark's moments never quote a card: only that you played it, together.
    case "who_more_likely_after_dark":
      return { title: "You played Who's More Likely: After Dark together.", detail: "After dark" };
    case "never_have_i_ever_after_dark":
      return { title: "You played Never Have I Ever: After Dark together.", detail: "After dark" };
    case "stone_paper_scissors":
      return spsMoment(run, partnerName);
    case "name_place_animal_thing":
      return npatMoment(run, partnerName);
    case "book_cricket":
      return cricketMoment(run, partnerName);
    case "tic_tac_toe":
      return tttMoment(run, partnerName);
    case "dots_and_boxes":
      return dotsMoment(run, partnerName);
    case "drop_four":
      return dropFourMoment(run, partnerName);
    case "petals":
      return petalsMoment(run, partnerName);
    case "rough_sketch":
      return sketchMoment(run, partnerName);
    case "chess":
      return chessMoment(run, partnerName);
    case "ludo":
      return ludoMoment(run, partnerName);
    case "quiz_battle":
      return quizMoment(run, partnerName);
    case "word_battle":
      return wordMoment(run, partnerName);
    // After dark's moments never quote a card or an answer: only that you played.
    case "truth_or_dare":
      return { title: "You played Truth or Dare together.", detail: "Six turns" };
    case "egg_race":
      return {
        title:
          run.winner === "me"
            ? "You found the egg first."
            : run.winner === "them"
              ? `${partnerName} found the egg first.`
              : "You found the egg in the same time.",
        detail: "Egg Race",
      };
    case "swim_team":
      return {
        title: `You swam ${Math.floor((run.distance ?? 0) / 1000)} m together.`,
        detail: "Swim Team",
      };
  }
}

/** The opener a finished run suggests (never sent on its own); an ended run, which you didn't play out, suggests none. */
export function starterFor(run: DuoActivityRun, partnerName: string): ConversationStarter | null {
  if (run.ended) return null;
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
    case "who_more_likely":
      return likelyStarter(run, partnerName);
    case "never_have_i_ever":
      return neverStarter(run, partnerName);
    // An After dark card is never put into the chat as a suggestion.
    case "who_more_likely_after_dark":
    case "never_have_i_ever_after_dark":
      return null;
    case "name_place_animal_thing":
      return npatStarter(run);
    case "movie_pick":
    case "stone_paper_scissors":
    case "book_cricket":
      return null;
    case "tic_tac_toe":
    case "dots_and_boxes":
    case "drop_four":
    case "petals":
    case "rough_sketch":
    case "chess":
    case "ludo":
    case "quiz_battle":
    case "word_battle":
      return null;
    // An After dark game is never put into the chat as a suggestion.
    case "truth_or_dare":
    case "egg_race":
    case "swim_team":
      return null;
  }
}

/**
 * One run as the server showed it (a response, or a live event). An older copy
 * than the one kept is ignored. When the viewer sees a run finish, it leaves the
 * moment's words (keyed by the server's moment) and its starter.
 *
 * `partnerName` is null while the other person's profile isn't known yet: the
 * run is kept, but nothing is worded, since the words start with their name
 * ("Kavya took it, 3–1"). The moment is worded the next time the run is seen
 * with the name (withServerRuns over the Duo's own runs does that at once).
 */
export function withServerRun(duo: Duo, run: DuoActivityRun, partnerName: string | null): Duo {
  const existing = duo.runs.find((known) => known.id === run.id);
  if (existing && existing.version > run.version) return duo;
  const incoming =
    run.kind === "rough_sketch" &&
    existing?.kind === "rough_sketch" &&
    run.strokes === null &&
    existing.strokes !== null
      ? { ...run, strokes: existing.strokes }
      : run;
  const sketchUpgrade =
    incoming.kind === "rough_sketch" &&
    existing?.kind === "rough_sketch" &&
    incoming.version === existing.version &&
    existing.strokes === null &&
    incoming.strokes !== null;
  // The same version is the same change seen twice (its live event and the answer's
  // response): the copy already here stays, so nothing re-renders for it, unless a
  // moment that waited for the partner's name can be worded now.
  const again = existing !== undefined && existing.version === incoming.version;
  let next: Duo = again
    ? sketchUpgrade
      ? {
          ...duo,
          runs: duo.runs.map((known) => (known.id === incoming.id ? incoming : known)),
        }
      : duo
    : {
        ...duo,
        runs: existing
          ? duo.runs.map((known) => (known.id === incoming.id ? incoming : known))
          : [...duo.runs, incoming],
        lastActivityAt: Math.max(duo.lastActivityAt, incoming.updatedAt),
      };
  if (!again && incoming.kind === "first_hangout") {
    if (incoming.saved) next = { ...next, savedPlanRunId: incoming.id };
    else if (next.savedPlanRunId === incoming.id) next = { ...next, savedPlanRunId: null };
  }
  if (incoming.status !== "completed") return next;

  if (partnerName === null) return next;

  const firstSight = incoming.moment !== null && !duo.moments.some((moment) => moment.runId === incoming.id);
  if (incoming.moment && firstSight) {
    const text = momentText(next, incoming, partnerName);
    if (text) {
      const moment: SharedMoment = {
        id: incoming.moment.id,
        room: roomOf(incoming.kind),
        type: incoming.kind,
        runId: incoming.id,
        createdAt: incoming.moment.createdAt,
        ...text,
      };
      next = { ...next, moments: [...next.moments, moment] };
    }
  }
  // A starter only for a finish the viewer witnessed (not for old runs loaded later).
  if (existing && existing.status !== "completed") {
    next = { ...next, starter: starterFor(incoming, partnerName) ?? next.starter };
  }
  return next;
}

/** The Duo's runs as the server listed them (when the Duo opens). */
export function withServerRuns(duo: Duo, runs: readonly DuoActivityRun[], partnerName: string | null): Duo {
  // Oldest first, so a moment's words can count the runs before it.
  return [...runs]
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .reduce((next, run) => withServerRun(next, run, partnerName), duo);
}

/**
 * The run was ended early (End game from its menu, or two weeks quiet): it
 * leaves no result, and has no finish to show. The server says so; a draw is
 * a finished game, not an ended one.
 */
export function isEndedRun(run: DuoActivityRun): boolean {
  return run.status === "completed" && run.ended;
}

/**
 * Whether a run has finished, and counts (it wasn't ended), since `before`: a
 * response or live event the viewer hadn't seen finish yet. The Duo's games
 * summary (how often each was played, how the last went) is then out of date;
 * the summary itself is always the server's. A second copy of the same finish
 * finds it finished already, so one finish is one refresh.
 */
export function finishedSince(before: Duo | undefined, after: Duo | undefined): boolean {
  if (!after || before?.runs === after.runs) return false;
  return after.runs.some(
    (run) =>
      run.status === "completed" &&
      !run.ended &&
      before?.runs.find((known) => known.id === run.id)?.status !== "completed",
  );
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
