// Every Duo activity drawn as it looks mid-play, on the paper it's played on, in
// two pens: rani for the viewer, ink for the other person. Used at 36–150px in
// place of icons or thumbnails (spec: "Game marks").
import type { ComponentType } from "react";
import type { ActivityKind } from "@/types";
import {
  NeverHaveIEverAfterDark,
  SwimTeam,
  TruthOrDare,
  WhoMoreLikelyAfterDark,
} from "./AfterDark";
import { QuizBattle, WordBattle } from "./Battles";
import { BookCricket } from "./BookCricket";
import { CampusMemory } from "./CampusMemory";
import { Chess, Ludo } from "./DeskGames";
import { DotsAndBoxes } from "./DotsAndBoxes";
import { FirstHangout } from "./FirstHangout";
import { GuessMe } from "./GuessMe";
import { MoviePick } from "./MoviePick";
import { NameGame } from "./NameGame";
import { Petals } from "./Petals";
import { RoughSketch } from "./RoughSketch";
import { NeverHaveIEver } from "./NeverHaveIEver";
import type { MarkProps } from "./papers";
import { Questions } from "./Questions";
import { SongSwap } from "./SongSwap";
import { ThisOrThat } from "./ThisOrThat";
import { TicTacToe } from "./TicTacToe";
import { WhoMoreLikely } from "./WhoMoreLikely";
import { WouldYouRather } from "./WouldYouRather";

export type { MarkProps };

export const GAME_MARKS: Readonly<Record<ActivityKind, ComponentType<MarkProps>>> = {
  this_or_that: ThisOrThat,
  would_you_rather: WouldYouRather,
  guess_me: GuessMe,
  who_more_likely: WhoMoreLikely,
  never_have_i_ever: NeverHaveIEver,
  name_place_animal_thing: NameGame,
  book_cricket: BookCricket,
  tic_tac_toe: TicTacToe,
  dots_and_boxes: DotsAndBoxes,
  petals: Petals,
  rough_sketch: RoughSketch,
  chess: Chess,
  ludo: Ludo,
  quiz_battle: QuizBattle,
  word_battle: WordBattle,
  who_more_likely_after_dark: WhoMoreLikelyAfterDark,
  never_have_i_ever_after_dark: NeverHaveIEverAfterDark,
  truth_or_dare: TruthOrDare,
  swim_team: SwimTeam,
  our_questions: Questions,
  first_hangout: FirstHangout,
  campus_memory: CampusMemory,
  song_swap: SongSwap,
  movie_pick: MoviePick,
};
