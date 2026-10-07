// Runtime parsers for stored Duos. Like everything read back from storage, a
// Duo is untrusted: it may come from an older build (before rooms, reactions
// and invitations existed), be hand-edited or corrupted. Each parser returns a
// well-formed value, defaulting or dropping whatever doesn't fit.
//
// Activity runs are the server's and are never read back from the device. A Duo
// saved by a build before Phase 14 (not marked `sealed`) holds what the
// simulated partner "did": its answers' moments, starters, songs, reactions and
// invitation replies. That history is cleared once, never shown or uploaded.
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { isRoomId } from "@/config/rooms";
import type { ActivityKind, ConversationStarter, Duo, DuoRoomId, MomentKind, SharedMoment } from "@/types";
import {
  isFiniteNumber,
  isRecord,
  isString,
  readBoolean,
  readList,
  readNullableNumber,
  readNumber,
  readOneOf,
  readString,
} from "./parse";
import { EMPTY_ACTIVITY, EMPTY_CONVERSATION, EMPTY_MOVIE, EMPTY_MUSIC } from "@/state/duo/model";

/** Written on every Duo this build saves: nothing in it was simulated. */
export const SEALED_DUO = "sealed";

const readRoom = (value: unknown): DuoRoomId | null =>
  isString(value) && isRoomId(value) ? value : null;
const readKind = (value: unknown): ActivityKind | null =>
  isString(value) && isActivityKind(value) ? value : null;

// ------------------------------------------------------------ conversation

function parseStarter(value: unknown): ConversationStarter | null {
  if (!isRecord(value) || !isString(value.context) || !isString(value.text)) return null;
  return { context: value.context, text: value.text };
}

// ------------------------------------------------------------------ moments

const MOMENT_ROOMS: Readonly<Record<"song_loved" | "movie_night", DuoRoomId>> = {
  song_loved: "music",
  movie_night: "movie",
};

function parseMomentKind(value: unknown): MomentKind | null {
  if (value === "song_loved" || value === "movie_night") return value;
  return readKind(value);
}

function parseMoment(value: unknown): SharedMoment | null {
  if (!isRecord(value) || !isString(value.id) || !isString(value.title)) return null;
  const type = parseMomentKind(value.type);
  if (!type) return null;
  const room =
    readRoom(value.room) ??
    (type === "song_loved" || type === "movie_night" ? MOMENT_ROOMS[type] : ACTIVITIES[type].room);
  return {
    id: value.id,
    room,
    type,
    title: value.title,
    detail: readString(value.detail),
    createdAt: readNumber(value.createdAt, 0),
    runId: readString(value.runId, value.id),
  };
}

// ------------------------------------------------------------ the movie

function readSubtitles(value: unknown): boolean {
  return readBoolean(isRecord(value) ? value.subtitles : undefined, true);
}

function parseRoomVisits(value: unknown): Partial<Record<DuoRoomId, number>> {
  if (!isRecord(value)) return {};
  const visits: Partial<Record<DuoRoomId, number>> = {};
  for (const [key, time] of Object.entries(value)) {
    if (isRoomId(key) && isFiniteNumber(time)) visits[key] = time;
  }
  return visits;
}

// ---------------------------------------------------------------------- Duo

export function parseDuo(value: unknown): Duo | null {
  if (!isRecord(value) || !isString(value.id) || !isString(value.profileId)) return null;
  const createdAt = readNumber(value.createdAt, 0);
  const lastSeenAt = readNumber(value.lastSeenAt, 0);
  const sealed = value[SEALED_DUO] === true;
  return {
    id: value.id,
    profileId: value.profileId,
    createdAt,
    lastActivityAt: readNumber(value.lastActivityAt, createdAt),
    lastSeenAt,
    // Older builds didn't track this: moments from before the last visit count as seen.
    momentsSeenAt: readNumber(value.momentsSeenAt, Math.max(lastSeenAt, createdAt)),
    status: readOneOf(value.status, ["active", "ended"], "active"),
    endedAt: readNullableNumber(value.endedAt),
    muted: readBoolean(value.muted, false),
    // The conversation is the server's: it's loaded when the chat opens. Messages
    // saved by earlier builds (with the simulated partner's replies) are dropped.
    messages: [],
    conversation: EMPTY_CONVERSATION,
    // Runs, and their summary, are the server's: they load with the Duo.
    runs: [],
    activity: EMPTY_ACTIVITY,
    moments: sealed ? readList(value.moments, parseMoment) : [],
    starter: sealed ? parseStarter(value.starter) : null,
    savedPlanRunId: sealed && isString(value.savedPlanRunId) ? value.savedPlanRunId : null,
    // The rooms are the server's (Phase 15): they load with the Duo. Only this
    // device's own choice of subtitles is kept.
    music: EMPTY_MUSIC,
    movie: { ...EMPTY_MOVIE, subtitles: readSubtitles(value.movie) },
    invitations: [],
    roomVisits: parseRoomVisits(value.roomVisits),
  };
}
