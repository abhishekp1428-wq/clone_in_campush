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
}

export const ACTIVITIES: Readonly<Record<ActivityKind, ActivityInfo>> = {
  this_or_that: {
    kind: "this_or_that",
    room: "games",
    title: "This or That",
    tagline: "5 questions to break the ice",
    purpose: "See where you agree.",
    length: "2 min",
  },
  two_truths: {
    kind: "two_truths",
    room: "games",
    title: "Two Truths",
    tagline: "Guess which one isn't true",
    purpose: "Learn something surprising.",
    length: "1 min",
  },
  guess_me: {
    kind: "guess_me",
    room: "games",
    title: "Guess Me",
    tagline: "How well are you paying attention?",
    purpose: "Find out what they'd choose.",
    length: "2 min",
  },
  would_you_rather: {
    kind: "would_you_rather",
    room: "games",
    title: "Would You Rather",
    tagline: "Choose your side",
    purpose: "Campus dilemmas, answered together.",
    length: "2 min",
  },
  our_questions: {
    kind: "our_questions",
    room: "questions",
    title: "Questions",
    tagline: "One real question, answered by both of you",
    purpose: "Go a little deeper than small talk.",
    length: "3 min",
  },
  first_hangout: {
    kind: "first_hangout",
    room: "hangout",
    title: "Build a first hangout",
    tagline: "Where, what mood and when",
    purpose: "See where you meet in the middle.",
    length: "2 min",
  },
  campus_bingo: {
    kind: "campus_bingo",
    room: "campus",
    title: "Campus Bingo",
    tagline: "Mark what you've done here",
    purpose: "Find the campus stories you share.",
    length: "1 min",
  },
  campus_memory: {
    kind: "campus_memory",
    room: "campus",
    title: "Campus Memories",
    tagline: "One moment only this campus has",
    purpose: "Share something only you two would get.",
    length: "3 min",
  },
  song_swap: {
    kind: "song_swap",
    room: "music",
    title: "Pick a song for each other",
    tagline: "Choose one, then swap",
    purpose: "Start a playlist that's yours.",
    length: "1 min",
  },
  movie_pick: {
    kind: "movie_pick",
    room: "movie",
    title: "What should we watch?",
    tagline: "Pick separately, reveal together",
    purpose: "Find a film you both want to see.",
    length: "1 min",
  },
};

export function isActivityKind(value: string | undefined): value is ActivityKind {
  return value !== undefined && Object.hasOwn(ACTIVITIES, value);
}
