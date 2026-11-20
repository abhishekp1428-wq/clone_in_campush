// The Duo activity catalogue. Every activity answers "what does this help two
// people do?". To add one: extend ActivityKind (types/duo.ts), add its entry
// here (with its room), a run type + parser, and a screen in
// components/duo/activities registered in pages/duo/DuoActivity.tsx.
import type { ActivityKind, DuoRoomId } from "@/types";

export interface ActivityInfo {
  kind: ActivityKind;
  room: DuoRoomId;
  title: string;
  /** One line on what it is. */
  tagline: string;
  /** What it helps two people do. */
  purpose: string;
  /** Rough length, e.g. "2 min". */
  length: string;
  /** Where the game sits in the catalogue. */
  group: "know" | "play" | "desk" | "afterDark" | "talk" | "hangout";
  /** Live together, taking turns over time, or either. */
  plays: "live" | "turns" | "both";
  /** False for a game that isn't open yet. */
  available: boolean;
}

export const ACTIVITIES: Readonly<Record<ActivityKind, ActivityInfo>> = {
  this_or_that: {
    kind: "this_or_that",
    room: "games",
    title: "This or That",
    tagline: "5 questions to break the ice",
    purpose: "See where you agree.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
  },
  two_truths: {
    kind: "two_truths",
    room: "games",
    title: "Two Truths",
    tagline: "Guess which one isn't true",
    purpose: "Learn something surprising.",
    length: "1 min",
    group: "know",
    plays: "turns",
    available: true,
  },
  guess_me: {
    kind: "guess_me",
    room: "games",
    title: "Guess Me",
    tagline: "How well are you paying attention?",
    purpose: "Find out what they'd choose.",
    length: "2 min",
    group: "know",
    plays: "turns",
    available: true,
  },
  would_you_rather: {
    kind: "would_you_rather",
    room: "games",
    title: "Would You Rather",
    tagline: "Choose your side",
    purpose: "Campus dilemmas, answered together.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
  },
  who_more_likely: {
    kind: "who_more_likely",
    room: "games",
    title: "Who's More Likely",
    tagline: "Point at one of you, then compare",
    purpose: "See who the two of you think is the one.",
    length: "2 min",
    group: "know",
    plays: "both",
    available: true,
  },
  never_have_i_ever: {
    kind: "never_have_i_ever",
    room: "games",
    title: "Never Have I Ever",
    tagline: "Campus confessions, sealed till both answer",
    purpose: "Find out what you've both been up to.",
    length: "3 min",
    group: "know",
    plays: "both",
    available: true,
  },
  stone_paper_scissors: {
    kind: "stone_paper_scissors",
    room: "games",
    title: "Stone Paper Scissors",
    tagline: "Best of five, thrown together",
    purpose: "Settle it the way every classroom did.",
    length: "2 min",
    group: "play",
    plays: "both",
    available: true,
  },
  name_place_animal_thing: {
    kind: "name_place_animal_thing",
    room: "games",
    title: "Name Place Animal Thing",
    tagline: "One letter, sixty seconds",
    purpose: "See who's quicker, and who's funnier.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
  },
  book_cricket: {
    kind: "book_cricket",
    room: "games",
    title: "Book Cricket",
    tagline: "Cricket at the back of a notebook",
    purpose: "Open a page, score the runs, chase the target.",
    length: "3 min",
    group: "play",
    plays: "both",
    available: true,
  },
  our_questions: {
    kind: "our_questions",
    room: "questions",
    title: "Questions",
    tagline: "One real question, answered by both of you",
    purpose: "Go a little deeper than small talk.",
    length: "3 min",
    group: "talk",
    plays: "turns",
    available: true,
  },
  first_hangout: {
    kind: "first_hangout",
    room: "hangout",
    title: "Build a first hangout",
    tagline: "Where, what mood and when",
    purpose: "See where you meet in the middle.",
    length: "2 min",
    group: "hangout",
    plays: "both",
    available: true,
  },
  campus_bingo: {
    kind: "campus_bingo",
    room: "campus",
    title: "Campus Bingo",
    tagline: "Mark what you've done here",
    purpose: "Find the campus stories you share.",
    length: "1 min",
    group: "know",
    plays: "turns",
    available: true,
  },
  campus_memory: {
    kind: "campus_memory",
    room: "campus",
    title: "Campus Memories",
    tagline: "One moment only this campus has",
    purpose: "Share something only you two would get.",
    length: "3 min",
    group: "talk",
    plays: "turns",
    available: true,
  },
  song_swap: {
    kind: "song_swap",
    room: "music",
    title: "Pick a song for each other",
    tagline: "Choose one, then swap",
    purpose: "Start a playlist that's yours.",
    length: "1 min",
    group: "hangout",
    plays: "both",
    available: true,
  },
  movie_pick: {
    kind: "movie_pick",
    room: "movie",
    title: "What should we watch?",
    tagline: "Pick separately, reveal together",
    purpose: "Find a film you both want to see.",
    length: "1 min",
    group: "hangout",
    plays: "both",
    available: true,
  },
};

export function isActivityKind(value: string | undefined): value is ActivityKind {
  return value !== undefined && Object.hasOwn(ACTIVITIES, value);
}
