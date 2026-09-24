// What a Duo should do next, and why, from the same onboarding answers Discover
// uses. Deterministic: the same Duo in the same state always gets the same
// suggestion (it moves on as you do things, and rotates by day once you've
// tried everything). Reasons are sentences; there is never a score.
import { ACTIVITIES } from "@/config/activities";
import { ROOM_ORDER, ROOMS } from "@/config/rooms";
import type { ActivityKind, Duo, DuoRoomId } from "@/types";
import { stableHash } from "./hash";
import { asClause, getSharedContext, type ContextTraits } from "./sharedContext";

export interface DuoExperience {
  room: DuoRoomId;
  /** A specific activity, or null to open the room. */
  activity: ActivityKind | null;
  title: string;
  /** Why this one, now. */
  reason: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const HANGOUT_IDEAS = new Set([
  "Coffee & conversation",
  "Campus walk",
  "Food hunt",
  "Campus event",
  "Canteen date",
  "Sunset & talk",
]);
const PLAYFUL_VIBES = new Set(["Funny", "Social", "Spontaneous", "Competitive"]);

/** Human reasons a room suits these two, for "Recommended because…". */
export function roomReasons(
  viewer: ContextTraits | null,
  partner: ContextTraits,
): Partial<Record<DuoRoomId, string>> {
  const shared = getSharedContext(viewer, partner);
  const reasons: Partial<Record<DuoRoomId, string>> = {};
  if (shared.sharedInterests.includes("Music")) reasons.music = "You both like Music.";
  if (shared.sharedInterests.includes("Movies")) reasons.movie = "You both picked Movies.";
  const playful = shared.sharedVibe.find((vibe) => PLAYFUL_VIBES.has(vibe));
  if (shared.sharedInterests.includes("Gaming")) reasons.games = "You both like Gaming.";
  else if (playful) reasons.games = `You're both ${playful.toLowerCase()}.`;
  const hangout = shared.sharedHangoutPreference.find((idea) => HANGOUT_IDEAS.has(idea));
  if (hangout) reasons.hangout = `You both picked ${hangout}.`;
  const rhythm = shared.signals.find((signal) => signal.kind === "rhythm");
  if (rhythm) reasons.campus = rhythm.sentence;
  else if (shared.sameYear) reasons.campus = `You're both in ${partner.year}.`;
  else if (shared.sameProgram) reasons.campus = `You're both in ${partner.program}.`;
  if (shared.signals.length >= 3) reasons.questions = "You already have plenty to talk about.";
  return reasons;
}

const roomFor = (kind: ActivityKind): DuoRoomId => ACTIVITIES[kind].room;

const completedRooms = (duo: Duo) =>
  new Set(duo.runs.filter((run) => run.status === "completed").map((run) => roomFor(run.kind)));

const TITLES: Readonly<Record<DuoRoomId, string>> = {
  music: "Listen together",
  movie: "Watch something together",
  games: "Play together",
  questions: "Let's talk about something",
  hangout: "Build your first hangout",
  campus: "Campus Bingo",
  moments: "Your moments",
};

const DEFAULT_ACTIVITY: Partial<Record<DuoRoomId, ActivityKind>> = {
  hangout: "first_hangout",
  campus: "campus_bingo",
  questions: "our_questions",
};

/**
 * The one experience to feature on the Duo home. A new Duo starts with what
 * you share most clearly (music, films) or an easy icebreaker; after that it
 * suggests somewhere you haven't been yet, never the room you just left.
 */
export function getRecommendedDuoExperience(
  viewer: ContextTraits | null,
  partner: ContextTraits,
  duo: Duo,
  now: number,
): DuoExperience {
  const reasons = roomReasons(viewer, partner);
  const signals = getSharedContext(viewer, partner).signals;
  const done = completedRooms(duo);
  const experience = (room: DuoRoomId, reason: string, title = TITLES[room]): DuoExperience => ({
    room,
    activity: DEFAULT_ACTIVITY[room] ?? null,
    title,
    reason,
  });

  // Just matched: the clearest shared thing, or five easy questions.
  if (done.size === 0) {
    if (reasons.music) return experience("music", reasons.music);
    if (reasons.movie) return experience("movie", reasons.movie);
    const [top] = signals;
    return {
      room: "games",
      activity: "this_or_that",
      title: "5 questions to break the ice",
      reason: top ? `Recommended because ${asClause(top.sentence)}.` : "An easy way to start.",
    };
  }

  const [latest] = duo.runs
    .filter((run) => run.status === "completed")
    .sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));
  const lastRoom = latest ? roomFor(latest.kind) : null;

  const candidates: { room: DuoRoomId; reason: string | undefined }[] = [
    { room: "hangout", reason: reasons.hangout },
    { room: "games", reason: lastRoom === "questions" ? "Try something different." : reasons.games },
    { room: "campus", reason: reasons.campus },
    { room: "music", reason: reasons.music },
    { room: "movie", reason: reasons.movie },
    { room: "questions", reason: reasons.questions ?? "Good questions make better conversations." },
  ];
  for (const { room, reason } of candidates) {
    if (reason && !done.has(room) && room !== lastRoom) return experience(room, reason);
  }
  for (const room of ROOM_ORDER) {
    if (!done.has(room) && room !== lastRoom) {
      return experience(room, ROOMS[room].description);
    }
  }

  // Everything's been tried: rotate by day, never back to the room you just left.
  const options = ROOM_ORDER.filter((room) => room !== lastRoom);
  const day = Math.floor((now - duo.createdAt) / DAY_MS);
  const room = options[(day + stableHash(duo.id)) % options.length] ?? "games";
  return experience(room, "Try something different.");
}

/**
 * The rooms to show on the Duo home. A new Duo sees the easiest three first
 * (Questions, Games, Music); the rest appear once you've done something
 * together. Everything stays reachable from "See all experiences".
 */
export function visibleRooms(duo: Duo): { rooms: DuoRoomId[]; hidden: number } {
  const warmedUp =
    duo.runs.some((run) => run.status === "completed") ||
    ROOM_ORDER.some((room) => !ROOMS[room].starter && duo.roomVisits[room] !== undefined);
  const rooms = warmedUp ? [...ROOM_ORDER] : ROOM_ORDER.filter((room) => ROOMS[room].starter);
  return { rooms, hidden: ROOM_ORDER.length - rooms.length };
}
