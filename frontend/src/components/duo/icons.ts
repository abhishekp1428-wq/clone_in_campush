import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  BookHeart,
  CalendarHeart,
  Clapperboard,
  Dices,
  Disc3,
  Drama,
  Grid3x3,
  Headphones,
  Heart,
  Landmark,
  Lightbulb,
  MessageCircleQuestion,
  Popcorn,
  Scale,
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
export const ROOM_TONES: Readonly<Record<DuoRoomId, { chip: string; deep: string; glow: string }>> = {
  music: { chip: "bg-primary/12 text-primary-ink", deep: "room-music", glow: "text-primary/40" },
  movie: { chip: "bg-plum/12 text-plum", deep: "room-movie", glow: "text-gold/30" },
  games: { chip: "bg-gold/15 text-gold-ink", deep: "room-games", glow: "text-primary/35" },
  questions: { chip: "bg-plum/12 text-plum", deep: "room-questions", glow: "text-primary/30" },
  hangout: { chip: "bg-gold/15 text-gold-ink", deep: "room-hangout", glow: "text-gold/35" },
  campus: { chip: "bg-primary/12 text-primary-ink", deep: "room-campus", glow: "text-gold/30" },
  moments: { chip: "bg-accent text-plum", deep: "room-moments", glow: "text-primary/30" },
};
