// What a Duo should do next, and why, from the same onboarding answers Discover
// uses: tonight's game, and whether a hangout is worth planning yet.
// Deterministic: the same Duo in the same state always gets the same suggestion
// (it moves on as you play, and rotates by day). Reasons are sentences; there is
// never a score.
import { ACTIVITIES } from "@/config/activities";
import { GAME_GROUPS } from "@/config/games";
import { ROOM_ORDER, ROOMS } from "@/config/rooms";
import type { ActivityKind, Duo, DuoActivityRun, DuoPresence, DuoRoomId } from "@/types";
import { isLiveCapable } from "./games/catalogue";
import { stableHash } from "./hash";
import { getSharedContext, type ContextTraits } from "./sharedContext";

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
  if (shared.signals.length >= 3) reasons.questions = "You already have plenty to talk about.";
  return reasons;
}

/** Played to the end: completed, and not ended early (End game, or two weeks untouched). */
const playedOut = (run: DuoActivityRun) => run.status === "completed" && !run.ended;

/** Whether Plan a hangout is open: a run played to the end (an ended one wasn't), or a visit to a non-starter room. */
export function hangoutOpen(duo: Duo): boolean {
  return (
    duo.runs.some(playedOut) ||
    ROOM_ORDER.some((room) => !ROOMS[room].starter && duo.roomVisits[room] !== undefined)
  );
}

// After dark is never suggested: it's there for whoever goes looking, never pushed.
const candidateGames = (): ActivityKind[] =>
  GAME_GROUPS.filter((group) => group.id !== "afterDark")
    .flatMap((group) => group.kinds)
    .filter((kind) => ACTIVITIES[kind].available);

// As the server counts `games`: an ended game wasn't played.
const hasPlayed = (duo: Duo, kind: ActivityKind) =>
  (duo.games[kind]?.played ?? 0) > 0 || duo.runs.some((run) => run.kind === kind && playedOut(run));

/**
 * The game to suggest tonight, and why in a plain sentence. A new Duo starts
 * with This or That; with the partner around, a live game you haven't played;
 * otherwise an unplayed game that rotates by day.
 */
export function tonightsGame(
  viewer: ContextTraits | null,
  partner: ContextTraits,
  duo: Duo,
  presence: DuoPresence,
  now: number,
  partnerName: string,
): { kind: ActivityKind; reason: string } {
  const games = candidateGames();
  const unplayed = games.filter((kind) => !hasPlayed(duo, kind));
  const day = Math.floor(now / DAY_MS) + stableHash(duo.id);

  if (unplayed.length === games.length && !duo.runs.some(playedOut)) {
    const shared = getSharedContext(viewer, partner).signals[0];
    return {
      kind: "this_or_that",
      reason: roomReasons(viewer, partner).games ?? shared?.sentence ?? "An easy way to start.",
    };
  }

  const together = presence.state === "online" || presence.state === "in_activity";
  if (together) {
    const live = unplayed.filter(isLiveCapable);
    const [first] = live;
    if (first) {
      const inIt = presence.activity && live.includes(presence.activity) ? presence.activity : first;
      return { kind: inIt, reason: `${partnerName}'s here, and you haven't played this yet.` };
    }
  }

  const fresh = unplayed[day % Math.max(unplayed.length, 1)];
  if (fresh) return { kind: fresh, reason: "You haven't played this one yet." };
  return { kind: games[day % games.length] ?? "this_or_that", reason: "Time for another round." };
}
