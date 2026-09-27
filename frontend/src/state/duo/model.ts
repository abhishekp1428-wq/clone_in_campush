// Building blocks for Duo transitions: a new Duo, adding runs and moments, and
// scheduling what the simulated partner does next. Everything here is pure:
// (duo, …, now) → duo.
import { ACTIVITIES } from "@/config/activities";
import { newId } from "@/lib/ids";
import type {
  ConversationSummary,
  ActivityKind,
  Duo,
  DuoActivityRun,
  DuoId,
  DuoMovieState,
  DuoMusicState,
  DuoRoomId,
  MomentKind,
  PartnerEvent,
  ProfileId,
  SharedMoment,
  TimedRun,
} from "@/types";

/** A conversation nothing has been said in (or not heard from the server yet). */
export const EMPTY_CONVERSATION: ConversationSummary = {
  lastSeq: 0,
  last: null,
  unread: 0,
  partnerReadUpTo: null,
};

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
    music: EMPTY_MUSIC,
    movie: EMPTY_MOVIE,
    invitations: [],
    partnerEvents: [],
    roomVisits: {},
  };
}

export function roomOf(kind: ActivityKind): DuoRoomId {
  return ACTIVITIES[kind].room;
}

const TIMED_KINDS: ReadonlySet<ActivityKind> = new Set([
  "our_questions",
  "campus_memory",
  "first_hangout",
  "campus_bingo",
  "song_swap",
]);

/** Runs whose partner side can arrive later. */
export function isTimedRun(run: DuoActivityRun): run is TimedRun {
  return TIMED_KINDS.has(run.kind);
}

export function withRun(duo: Duo, run: DuoActivityRun, now: number): Duo {
  const exists = duo.runs.some((existing) => existing.id === run.id);
  return {
    ...duo,
    runs: exists
      ? duo.runs.map((existing) => (existing.id === run.id ? run : existing))
      : [...duo.runs, run],
    lastActivityAt: now,
  };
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

/** Queues something the partner will do, keeping the queue in time order. */
export function schedule(duo: Duo, event: PartnerEvent): Duo {
  const events = [...duo.partnerEvents, event].sort((a, b) => a.dueAt - b.dueAt);
  return { ...duo, partnerEvents: events };
}

export function unschedule(duo: Duo, keep: (event: PartnerEvent) => boolean): Duo {
  const events = duo.partnerEvents.filter(keep);
  return events.length === duo.partnerEvents.length ? duo : { ...duo, partnerEvents: events };
}

export function completedRuns(duo: Duo): number {
  return duo.runs.filter((run) => run.status === "completed").length;
}
