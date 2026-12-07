import type { ActivityKind } from "@/types";

/**
 * How crooked each game's drawing sits, in degrees: never straight, and
 * alternating down a group the way the Games screen first lists it, as sheets
 * dropped on a desk do. Per game rather than per row, so its cover holds it at
 * the same angle and the lift from row to cover never twists.
 */
export const GAME_TILT: Readonly<Record<ActivityKind, number>> = {
  this_or_that: -1,
  would_you_rather: 2,
  who_more_likely: -2,
  never_have_i_ever: 1.5,
  guess_me: -1.5,
  two_truths: 1,
  campus_bingo: -2,
  stone_paper_scissors: 1.5,
  name_place_animal_thing: -1,
  book_cricket: 2,
  dots_and_boxes: -2,
  tic_tac_toe: 1.5,
  drop_four: -1,
  petals: 2,
  rough_sketch: -1.5,
  quiz_battle: 1,
  word_battle: -2,
  chess: 1.5,
  ludo: -1,
  who_more_likely_after_dark: -1,
  never_have_i_ever_after_dark: 1.5,
  truth_or_dare: -2,
  egg_race: 1,
  swim_team: -1.5,
  our_questions: -1.5,
  first_hangout: 1,
  campus_memory: -1,
  song_swap: 2,
  movie_pick: -2,
};
