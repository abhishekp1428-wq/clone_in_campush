import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BookHeart,
  BookOpen,
  Brush,
  CalendarHeart,
  Clapperboard,
  CircleDot,
  Crown,
  Dice5,
  Dices,
  Disc3,
  Drama,
  Droplets,
  Egg,
  Grid3x3,
  Grip,
  Hash,
  Hand,
  Headphones,
  Heart,
  Flower2,
  Pointer,
  PenLine,
  ShieldQuestion,
  Landmark,
  Lightbulb,
  MessageCircleQuestion,
  Moon,
  Popcorn,
  Scale,
  SpellCheck,
  Timer,
  School,
} from "lucide-react";
import type { ActivityKind, DuoRoomId, MomentKind } from "@/types";

export const ROOM_ICONS: Readonly<Record<DuoRoomId, LucideIcon>> = {
  music: Headphones,
  movie: Clapperboard,
  games: Dices,
  questions: MessageCircleQuestion,
  hangout: CalendarHeart,
  campus: School,
  moments: BookHeart,
};

export const ACTIVITY_ICONS: Readonly<Record<ActivityKind, LucideIcon>> = {
  this_or_that: ArrowLeftRight,
  would_you_rather: Scale,
  two_truths: Drama,
  guess_me: Lightbulb,
  our_questions: MessageCircleQuestion,
  first_hangout: CalendarHeart,
  campus_bingo: Grid3x3,
  campus_memory: Landmark,
  song_swap: Disc3,
  movie_pick: Clapperboard,
  who_more_likely: Pointer,
  never_have_i_ever: ShieldQuestion,
  stone_paper_scissors: Hand,
  name_place_animal_thing: PenLine,
  book_cricket: BookOpen,
  tic_tac_toe: Hash,
  dots_and_boxes: Grip,
  drop_four: CircleDot,
  petals: Flower2,
  rough_sketch: Brush,
  chess: Crown,
  ludo: Dice5,
  quiz_battle: Timer,
  word_battle: SpellCheck,
  who_more_likely_after_dark: Pointer,
  never_have_i_ever_after_dark: ShieldQuestion,
  truth_or_dare: Moon,
  egg_race: Egg,
  swim_team: Droplets,
};

export const MOMENT_ICONS: Readonly<Record<MomentKind, LucideIcon>> = {
  ...ACTIVITY_ICONS,
  song_loved: Heart,
  movie_night: Popcorn,
};

/**
 * Each room's colour, from the one palette: warm and plum-based, never neon.
 * `surface` tints a card; `deep` is the immersive room background.
 */
export const ROOM_TONES: Readonly<Record<DuoRoomId, { chip: string; deep: string }>> = {
  music: { chip: "bg-primary/12 text-primary-ink", deep: "room-music" },
  movie: { chip: "bg-plum/12 text-plum", deep: "room-movie" },
  games: { chip: "bg-gold/15 text-gold-ink", deep: "room-games" },
  questions: { chip: "bg-plum/12 text-plum", deep: "room-questions" },
  hangout: { chip: "bg-gold/15 text-gold-ink", deep: "room-hangout" },
  campus: { chip: "bg-primary/12 text-primary-ink", deep: "room-campus" },
  moments: { chip: "bg-accent text-plum", deep: "room-moments" },
};
