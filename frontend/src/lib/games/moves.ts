import type { DuoActivityRun } from "@/types";

/** Whether the other person has moved on this run, so the viewer is the one to go. */
export function partnerMoved(run: DuoActivityRun): boolean {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
    case "guess_me":
    case "who_more_likely":
    case "never_have_i_ever":
    case "who_more_likely_after_dark":
    case "never_have_i_ever_after_dark":
    case "name_place_animal_thing":
    case "quiz_battle":
    case "word_battle":
      return run.partnerAnswered.length > 0;
    case "stone_paper_scissors":
      return run.partnerThrew;
    case "our_questions":
    case "campus_memory":
    case "first_hangout":
    case "campus_bingo":
    case "song_swap":
      return run.partnerAnswered;
    case "two_truths":
      return run.author === "them";
    case "book_cricket":
      return run.batting === "me";
    case "movie_pick":
      return run.rounds.some((round) => round.partnerPicked);
    case "tic_tac_toe":
    case "dots_and_boxes":
    case "drop_four":
      return run.turn === "me" && (run.moves.length > 0 || run.startedBy === "them");
    case "petals":
      return run.turn === "me" && (run.pattern !== null || run.guesses.length > 0 || run.startedBy === "them");
    case "rough_sketch":
      return run.turn === "me" && (run.hasDrawing || run.guesses.length > 0 || run.startedBy === "them");
    case "truth_or_dare":
      return run.turn === "me" && run.turns.some((turn) => turn.by === "them");
    case "egg_race":
      // They found the egg; you haven't run it yet.
      return run.partnerFinished && run.mine === null;
    case "swim_team":
      // Played live, together: there's no move to wait on.
      return false;
    case "chess":
      return run.turn === "me" && (run.moves.length > 0 || run.startedBy === "them");
    case "ludo":
      return run.turn === "me" && run.steps.some((step) => step.by === "them");
  }
}
