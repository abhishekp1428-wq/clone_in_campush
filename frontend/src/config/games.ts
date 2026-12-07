// How the Games room groups the catalogue. Each group lists its games in the
// order the room shows them; the rest of what a game is lives in activities.ts.
import type { ActivityKind } from "@/types";

export interface GameGroup {
  id: "know" | "play" | "desk" | "afterDark";
  title: string;
  kinds: readonly ActivityKind[];
}

export const GAME_GROUPS: readonly GameGroup[] = [
  {
    id: "know",
    title: "Get to know each other",
    kinds: ["this_or_that", "would_you_rather", "who_more_likely", "never_have_i_ever", "guess_me", "two_truths", "campus_bingo"],
  },
  {
    id: "play",
    title: "Just play",
    kinds: [
      "stone_paper_scissors",
      "name_place_animal_thing",
      "book_cricket",
      "dots_and_boxes",
      "tic_tac_toe",
      "drop_four",
      "petals",
      "rough_sketch",
      "quiz_battle",
      "word_battle",
    ],
  },
  { id: "desk", title: "Desk games", kinds: ["chess", "ludo"] },
  // Shown only while both members have After dark on (lib/games/catalogue.ts).
  {
    id: "afterDark",
    title: "After dark",
    kinds: [
      "who_more_likely_after_dark",
      "never_have_i_ever_after_dark",
      "truth_or_dare",
      "egg_race",
      "swim_team",
    ],
  },
];
