// Building blocks for Duo transitions: a new Duo, and keeping moments. Everything
// here is pure: (duo, …, now) → duo.
import { ACTIVITIES } from "@/config/activities";
import type {
  AfterDark,
  DuoNaming,
  ActivityKind,
  ActivitySummary,
  ConversationSummary,
  Duo,
  DuoId,
  DuoMovieState,
  DuoMusicState,
  DuoRoomId,
  ProfileId,
} from "@/types";

/** A conversation nothing has been said in (or not heard from the server yet). */
export const EMPTY_CONVERSATION: ConversationSummary = {
  lastSeq: 0,
  last: null,
  unread: 0,
  partnerReadUpTo: null,
  partnerDeliveredUpTo: 0,
  partnerReadAt: null,
};

/** No activities yet (or not heard from the server yet). */
export const EMPTY_ACTIVITY: ActivitySummary = { runs: 0, readyAt: null };
/** Both switches off: a new Duo, an ended one, and one the server hasn't answered for yet. */
export const AFTER_DARK_OFF: AfterDark = { mine: false, theirs: false };
/** No name, nothing waiting, both switches off: until the server says otherwise. */
export const NO_NAMING: DuoNaming = {
  name: null,
  proposal: null,
  board: { hiddenMine: false, hiddenTheirs: false, showNameMine: false, showNameTheirs: false },
};

/** Shared playback nobody has started (version 0: anything from the server is newer). */
const STILL = { playing: false, positionMs: 0, at: 0, version: 0, by: null } as const;

export const EMPTY_MUSIC: DuoMusicState = {
  queue: [],
  currentItemId: null,
  reactions: [],
  playback: STILL,
};

export const EMPTY_MOVIE: DuoMovieState = {
  movieId: null,
  playback: STILL,
  subtitles: true,
  sceneReactions: [],
};

/** A fresh Duo on this device for the server's Duo `id` (its match's id). */
export function newDuo(id: DuoId, profileId: ProfileId, now: number): Duo {
  return {
    id,
    profileId,
    createdAt: now,
    lastActivityAt: now,
    lastSeenAt: 0,
    momentsSeenAt: now,
    status: "active",
    endedAt: null,
    muted: false,
    afterDark: AFTER_DARK_OFF,
    naming: NO_NAMING,
    messages: [],
    runs: [],
    moments: [],
    starter: null,
    savedPlanRunId: null,
    conversation: EMPTY_CONVERSATION,
    activity: EMPTY_ACTIVITY,
    games: {},
    music: EMPTY_MUSIC,
    movie: EMPTY_MOVIE,
    invitations: [],
    roomVisits: {},
  };
}

export function roomOf(kind: ActivityKind): DuoRoomId {
  return ACTIVITIES[kind].room;
}
