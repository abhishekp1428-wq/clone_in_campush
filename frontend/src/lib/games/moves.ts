import type { DuoActivityRun } from "@/types";

/** Whether the other person has moved on this run, so the viewer is the one to go. */
export function partnerMoved(run: DuoActivityRun): boolean {
  switch (run.kind) {
    case "this_or_that":
    case "would_you_rather":
    case "guess_me":
    case "who_more_likely":
    case "never_have_i_ever":
    case "name_place_animal_thing":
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
  }
}
