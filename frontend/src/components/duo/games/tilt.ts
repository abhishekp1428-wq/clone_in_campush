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
  our_questions: -1.5,
  first_hangout: 1,
  campus_memory: -1,
  song_swap: 2,
  movie_pick: -2,
};
