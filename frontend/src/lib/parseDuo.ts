// Runtime parsers for stored Duos. Like everything read back from storage, a
// Duo is untrusted: it may come from an older build (before rooms, reactions
// and invitations existed), be hand-edited or corrupted. Each parser returns a
// well-formed value, defaulting or dropping whatever doesn't fit.
//
// Activity runs are the server's and are never read back from the device. A Duo
// saved by a build before Phase 14 (not marked `sealed`) holds what the
// simulated partner "did": its answers' moments, starters, songs, reactions and
// invitation replies. That history is cleared once, never shown or uploaded.
import { isRoomId } from "@/config/rooms";
import type { ConversationStarter, Duo, DuoRoomId } from "@/types";
import {
  isFiniteNumber,
  isRecord,
  isString,
  readBoolean,
  readNullableNumber,
  readNumber,
  readOneOf,
} from "./parse";
import { AFTER_DARK_OFF, EMPTY_ACTIVITY, EMPTY_CONVERSATION, EMPTY_MOVIE, EMPTY_MUSIC, NO_NAMING } from "@/state/duo/model";

/** Written on every Duo this build saves: nothing in it was simulated. */
export const SEALED_DUO = "sealed";


// ------------------------------------------------------------ conversation

function parseStarter(value: unknown): ConversationStarter | null {
  if (!isRecord(value) || !isString(value.context) || !isString(value.text)) return null;
  return { context: value.context, text: value.text };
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
    // The server's: off until it says otherwise, whatever this device saved.
    afterDark: AFTER_DARK_OFF,
    naming: NO_NAMING,
    // The conversation is the server's: it's loaded when the chat opens. Messages
    // saved by earlier builds (with the simulated partner's replies) are dropped.
    messages: [],
    conversation: EMPTY_CONVERSATION,
    // Runs, and their summary, are the server's: they load with the Duo.
    runs: [],
    activity: EMPTY_ACTIVITY,
    // What the Duo has played is the server's too.
    games: {},
    // The shared history is the server's too (Phase 16): it loads with the Duo
    // from `GET /v1/duos/{id}/moments`. Reading it back from the device meant a
    // moment lived only on the browser that saw it happen, and disagreed with
    // the server as soon as the other person did something.
    moments: [],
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
