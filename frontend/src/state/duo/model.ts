// Building blocks for Duo transitions: a new Duo, and keeping moments. Everything
// here is pure: (duo, …, now) → duo.
import { ACTIVITIES } from "@/config/activities";
import { newId } from "@/lib/ids";
import type {
  ActivityKind,
  ActivitySummary,
  ConversationSummary,
  Duo,
  DuoId,
  DuoMovieState,
  DuoMusicState,
  DuoRoomId,
  MomentKind,
  ProfileId,
  SharedMoment,
} from "@/types";

/** A conversation nothing has been said in (or not heard from the server yet). */
export const EMPTY_CONVERSATION: ConversationSummary = {
  lastSeq: 0,
  last: null,
  unread: 0,
  partnerReadUpTo: null,
};

/** No activities yet (or not heard from the server yet). */
export const EMPTY_ACTIVITY: ActivitySummary = { runs: 0, readyAt: null };

export const EMPTY_MUSIC: DuoMusicState = {
  queue: [],
  currentItemId: null,
  positionMs: 0,
  reactions: [],
  partnerListening: false,
};

export const EMPTY_MOVIE: DuoMovieState = {
  movieId: null,
  positionMs: 0,
  subtitles: true,
  partnerWatching: false,
  sceneDiscussed: false,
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
    messages: [],
    runs: [],
    moments: [],
    starter: null,
    savedPlanRunId: null,
    conversation: EMPTY_CONVERSATION,
    activity: EMPTY_ACTIVITY,
    music: EMPTY_MUSIC,
    movie: EMPTY_MOVIE,
    invitations: [],
    roomVisits: {},
  };
}

export function roomOf(kind: ActivityKind): DuoRoomId {
  return ACTIVITIES[kind].room;
}

export interface MomentInput {
  room: DuoRoomId;
  type: MomentKind;
  title: string;
  detail: string;
  /** One moment per source: a run id, `song:<id>`, `scene:<id>`. */
  runId: string;
}

/** Keeps a moment, once per source. */
export function withMoment(duo: Duo, input: MomentInput, now: number): Duo {
  if (duo.moments.some((existing) => existing.runId === input.runId)) return duo;
  const moment: SharedMoment = { id: newId("moment", now), createdAt: now, ...input };
  return { ...duo, moments: [...duo.moments, moment], lastActivityAt: now };
}

export function completedRuns(duo: Duo): number {
  return duo.runs.filter((run) => run.status === "completed").length;
}
