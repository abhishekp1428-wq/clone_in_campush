// What the landing page shows, taken from the app's own data: a real bundled
// student, the real shared-context engine, real tracks, films and rooms. The
// page demonstrates the product rather than describing an imaginary one.
import { ROOMS } from "@/config/rooms";
import { facePhoto } from "@/data/demoPhotos";
import { MOVIES } from "@/data/movies";
import { MUSIC_TRACKS } from "@/data/music";
import { PROFILES } from "@/data/profiles";
import { getSharedContext, type ContextTraits } from "@/lib/sharedContext";
import type { DiscoveryProfile, DuoRoomId } from "@/types";
import { photoAt } from "./photos";

/** The sections the navbar and footer link to, in page order. */
export const NAV_LINKS = [
  { id: "how", label: "How it works" },
  { id: "duo", label: "Duo" },
  { id: "safety", label: "Safety" },
  { id: "plans", label: "Plans" },
] as const;

function bundled(id: string): DiscoveryProfile {
  const profile = PROFILES.find((candidate) => candidate.id === id);
  if (!profile) throw new Error(`Landing showcase needs the bundled profile ${id}`);
  return profile;
}

/** The person the showcase visitor meets. */
export const PARTNER = bundled("cc-aarushi");

/** The card waiting behind hers in the deck. */
export const NEXT_IN_DECK = bundled("cc-meher");

/**
 * A profile as a card on this page shows it: card-sized photos, and only the
 * first one when nobody can flip through (the app's card loads every photo up
 * front, which a phone on mobile data shouldn't pay for twice over).
 */
function asCard(profile: DiscoveryProfile, gallery: boolean): DiscoveryProfile {
  const photos = gallery ? profile.photos : profile.photos.slice(0, 1);
  return { ...profile, photos: photos.map((src) => photoAt(src, "card")) };
}

/** Her card in the hero's phone, where it's only ever on its first photo. */
export const PARTNER_IN_PHONE = asCard(PARTNER, false);
export const NEXT_IN_PHONE = asCard(NEXT_IN_DECK, false);

/** Her card in the Discover section, which you can flip through. */
export const PARTNER_GALLERY = asCard(PARTNER, true);

/** The showcase visitor: "you", as far as the page's story goes. */
export const VIEWER = {
  name: "Abhay",
  photo: facePhoto(68),
  program: "Computer Science",
  year: "2nd year",
  interests: ["Music", "Coffee", "Photography", "Movies"],
  vibes: ["Curious", "Funny"],
  campusRhythm: ["Café & conversations"],
  firstHangout: ["Coffee & conversation", "Food hunt"],
  intention: "something_real",
} as const satisfies ContextTraits & { name: string; photo: string };

/** What the two of them share, from the same engine Discover uses. */
export const SHARED = getSharedContext(
  {
    ...VIEWER,
    interests: [...VIEWER.interests],
    vibes: [...VIEWER.vibes],
    campusRhythm: [...VIEWER.campusRhythm],
    firstHangout: [...VIEWER.firstHangout],
  },
  PARTNER,
);

/** The handful of plain-language reasons shown around the card. */
export const SHARED_LINES: readonly string[] = SHARED.signals.slice(0, 3).map((signal) => signal.sentence);

/** Short labels for chips: "3 shared interests", "Same year"… */
export const SHARED_SHORT: readonly string[] = SHARED.signals.slice(0, 4).map((signal) => signal.short);

/** How many things they share, counted the way the app counts them. */
export const SHARED_COUNT = SHARED.signals.length;

function titleOf<T extends { id: string; title: string }>(list: readonly T[], id: string): T {
  const item = list.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Landing showcase needs ${id}`);
  return item;
}

const midnight = titleOf(MUSIC_TRACKS, "trk-midnight-drive");
const sunset = titleOf(MUSIC_TRACKS, "trk-sunset-steps");
const monsoon = titleOf(MOVIES, "mov-monsoon-letters");

export interface RoomPick {
  title: string;
  detail?: string;
}

export interface RoomDemo {
  room: DuoRoomId;
  /** The room's own name and invitation, as the app says them. */
  title: string;
  headline: string;
  /** What the two of them are doing. */
  prompt: string;
  mine: RoomPick;
  theirs: RoomPick;
  /** What the reveal says. */
  result: string;
}

const room = (id: DuoRoomId) => ROOMS[id];

/**
 * Six rooms, each playing the same small ritual: choose, lock, 3·2·1, reveal,
 * keep the moment. The picks are real content from the app.
 */
export const ROOM_DEMOS: readonly RoomDemo[] = [
  {
    room: "music",
    title: room("music").title,
    headline: room("music").headline,
    prompt: "Pick a song for each other.",
    mine: { title: midnight.title, detail: midnight.artist },
    theirs: { title: sunset.title, detail: sunset.artist },
    result: "Swapped — both are in your queue.",
  },
  {
    room: "movie",
    title: room("movie").title,
    headline: room("movie").headline,
    prompt: "Choose tonight's film.",
    mine: { title: monsoon.title, detail: "Picked first" },
    theirs: { title: monsoon.title, detail: "Picked second" },
    result: "You picked the same film.",
  },
  {
    room: "games",
    title: room("games").title,
    headline: room("games").headline,
    prompt: "Late-night chai or morning coffee?",
    mine: { title: "Late-night chai" },
    theirs: { title: "Late-night chai" },
    result: "Same answer.",
  },
  {
    room: "questions",
    title: room("questions").title,
    headline: room("questions").headline,
    prompt: "What's a place you could visit forever?",
    mine: { title: "The old library steps." },
    theirs: { title: "Anywhere near the sea." },
    result: "Two good answers. Ask about theirs.",
  },
  {
    room: "hangout",
    title: room("hangout").title,
    headline: room("hangout").headline,
    prompt: "Where would a first hangout go?",
    mine: { title: "Coffee", detail: "Evening" },
    theirs: { title: "Coffee", detail: "Campus walk after" },
    result: "You both chose coffee.",
  },
  {
    room: "campus",
    title: room("campus").title,
    headline: room("campus").headline,
    prompt: "Campus bingo: tick what's true.",
    mine: { title: "Had chai after 10 PM", detail: "and 2 more" },
    theirs: { title: "Had chai after 10 PM", detail: "and 2 more" },
    result: "You both checked 3.",
  },
];

/** A single Duo evening, as the moments wall keeps it. */
export const MOMENTS: readonly { time: string; room: DuoRoomId; text: string }[] = [
  { time: "9:42 PM", room: "games", text: "You both picked “Late-night chai.”" },
  { time: "10:03 PM", room: "music", text: `You listened to “${midnight.title}” together.` },
  { time: "10:15 PM", room: "questions", text: "You answered the same question." },
  { time: "10:28 PM", room: "hangout", text: "First hangout idea: “Coffee & conversation.”" },
];
