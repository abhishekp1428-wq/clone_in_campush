// The rooms of a Duo. Each room is a different way to spend time together and
// holds one or more activities (config/activities.ts). To add a room: extend
// DuoRoomId (types/duo.ts), add it here, give it an icon (components/duo/icons.ts)
// and a screen in pages/duo/DuoRoom.tsx. A future "Study Together" or "Photo
// Challenge" room plugs in the same way.
import type { ActivityKind, DuoRoomId } from "@/types";

/** Small labels that say what kind of time a room is. */
export type RoomCategory = "Listen" | "Watch" | "Play" | "Talk" | "Plan" | "Campus" | "Memory";

export interface DuoRoomInfo {
  id: DuoRoomId;
  category: RoomCategory;
  title: string;
  /** The room's invitation, e.g. "Listen together." */
  headline: string;
  /** One line on what you do there. */
  description: string;
  activities: readonly ActivityKind[];
  /**
   * Offered from the start. The others appear once a Duo has done something
   * together, so a new Duo isn't handed seven rooms at once. Movie is open from
   * day one; the first hangout stays gated until the Duo has warmed up.
   */
  starter: boolean;
}

export const ROOMS: Readonly<Record<DuoRoomId, DuoRoomInfo>> = {
  music: {
    id: "music",
    category: "Listen",
    title: "Music Room",
    headline: "Listen together.",
    description: "Put something on and hear it at the same time.",
    activities: ["song_swap"],
    starter: true,
  },
  movie: {
    id: "movie",
    category: "Watch",
    title: "Movie Room",
    headline: "Watch something together.",
    description: "Pick a film together, then watch side by side.",
    activities: ["movie_pick"],
    starter: true,
  },
  games: {
    id: "games",
    category: "Play",
    title: "Games Room",
    headline: "Play together.",
    description: "Something fun while you get to know each other.",
    activities: ["this_or_that", "two_truths", "guess_me", "would_you_rather"],
    starter: true,
  },
  questions: {
    id: "questions",
    category: "Talk",
    title: "Questions Room",
    headline: "Let's talk about something.",
    description: "Good questions make better conversations.",
    activities: ["our_questions"],
    starter: true,
  },
  hangout: {
    id: "hangout",
    category: "Plan",
    title: "First Hangout",
    headline: "Build your first hangout.",
    description: "Choose separately, then see where you meet in the middle.",
    activities: ["first_hangout"],
    starter: false,
  },
  campus: {
    id: "campus",
    category: "Campus",
    title: "Campus Room",
    headline: "Your campus.",
    description: "Things only people from your campus would get.",
    activities: ["campus_bingo", "campus_memory"],
    starter: false,
  },
  moments: {
    id: "moments",
    category: "Memory",
    title: "Shared Moments",
    headline: "Your moments.",
    description: "What you've done together, kept.",
    activities: [],
    starter: false,
  },
};

/** The rooms you can spend time in, in the order the Duo lists them. */
export const ROOM_ORDER: readonly DuoRoomId[] = [
  "music",
  "movie",
  "games",
  "questions",
  "hangout",
  "campus",
];

export function isRoomId(value: string | undefined): value is DuoRoomId {
  return value !== undefined && Object.hasOwn(ROOMS, value);
}
