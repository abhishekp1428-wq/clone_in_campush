// Runtime parsers for stored Duos. Like everything read back from storage, a
// Duo is untrusted: it may come from an older build (before rooms, reactions
// and invitations existed), be hand-edited or corrupted. Each parser returns a
// well-formed value, defaulting or dropping whatever doesn't fit.
import { ACTIVITIES, isActivityKind } from "@/config/activities";
import { isRoomId } from "@/config/rooms";
import type {
  ActivityKind,
  ActivityRunStatus,
  Choice,
  ChoiceRound,
  ConversationStarter,
  Duo,
  DuoActivityRun,
  DuoInvitation,
  DuoMovieState,
  DuoMusicState,
  DuoRoomId,
  GuessMeRound,
  HangoutPicks,
  InvitationStatus,
  Message,
  MessageReaction,
  MessageReactionEmoji,
  MomentKind,
  MoviePickRound,
  MusicReactionEmoji,
  PartnerEvent,
  PendingReply,
  QueueItem,
  SharedMoment,
  TrackReaction,
} from "@/types";
import {
  isFiniteNumber,
  isOneOf,
  isRecord,
  isString,
  readBoolean,
  readList,
  readNullableNumber,
  readNumber,
  readOneOf,
  readString,
  readStringList,
} from "./parse";

const RUN_STATUSES: readonly ActivityRunStatus[] = [
  "inProgress",
  "waitingForPartner",
  "readyToReveal",
  "completed",
];
const PARTICIPANTS = ["me", "them"] as const;
const MESSAGE_REACTIONS: readonly MessageReactionEmoji[] = ["❤️", "😂", "✨", "👍"];
const MUSIC_REACTIONS: readonly MusicReactionEmoji[] = ["♥", "✨", "😂", "🔥"];
const INVITATION_STATUSES: readonly InvitationStatus[] = [
  "sent",
  "pending",
  "accepted",
  "declined",
  "expired",
];

const readRoom = (value: unknown): DuoRoomId | null =>
  isString(value) && isRoomId(value) ? value : null;
const readKind = (value: unknown): ActivityKind | null =>
  isString(value) && isActivityKind(value) ? value : null;

// ------------------------------------------------------------ conversation

function parseMessageReaction(value: unknown): MessageReaction | null {
  if (!isRecord(value) || !isOneOf(value.emoji, MESSAGE_REACTIONS) || !isOneOf(value.from, PARTICIPANTS)) {
    return null;
  }
  return { emoji: value.emoji, from: value.from, at: readNumber(value.at, 0) };
}

function parseMessage(value: unknown): Message | null {
  if (
    !isRecord(value) ||
    !isString(value.id) ||
    !isOneOf(value.from, PARTICIPANTS) ||
    !isString(value.text) ||
    !isFiniteNumber(value.time)
  ) {
    return null;
  }
  // At most one reaction per person.
  const reactions = readList(value.reactions, parseMessageReaction).filter(
    (reaction, i, all) => all.findIndex((other) => other.from === reaction.from) === i,
  );
  return {
    id: value.id,
    from: value.from,
    text: value.text,
    time: value.time,
    status: readOneOf(value.status, ["sent", "read", "failed"], "sent"),
    reactions,
  };
}

function parseStarter(value: unknown): ConversationStarter | null {
  if (!isRecord(value) || !isString(value.context) || !isString(value.text)) return null;
  return { context: value.context, text: value.text };
}

function parsePendingReply(value: unknown): PendingReply | null {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.typingAt) ||
    !isFiniteNumber(value.dueAt) ||
    !isString(value.text)
  ) {
    return null;
  }
  return { typingAt: value.typingAt, dueAt: value.dueAt, text: value.text };
}

// --------------------------------------------------------------------- runs

const parseChoice = (value: unknown): Choice | null =>
  value === 0 || value === 1 ? value : null;

function parseChoiceRound(value: unknown): ChoiceRound | null {
  if (!isRecord(value) || !isString(value.questionId)) return null;
  const mine = parseChoice(value.mine);
  const theirs = parseChoice(value.theirs);
  if (mine === null || theirs === null) return null;
  return { questionId: value.questionId, mine, theirs };
}

function parseGuessMeRound(value: unknown): GuessMeRound | null {
  if (!isRecord(value) || !isString(value.questionId)) return null;
  const options = readStringList(value.options);
  const guess = readNumber(value.guess, -1);
  const answer = readNumber(value.answer, -1);
  if (options[guess] === undefined || options[answer] === undefined) return null;
  return { questionId: value.questionId, options, guess, answer };
}

function parsePicks(value: unknown): HangoutPicks | null {
  if (!isRecord(value)) return null;
  return {
    where: readStringList(value.where),
    mood: readStringList(value.mood),
    when: readStringList(value.when),
  };
}

function parseMoviePickRound(value: unknown): MoviePickRound | null {
  if (!isRecord(value) || !isString(value.mine) || !isString(value.theirs)) return null;
  return { optionIds: readStringList(value.optionIds), mine: value.mine, theirs: value.theirs };
}

function parseRun(value: unknown): DuoActivityRun | null {
  if (!isRecord(value) || !isString(value.id) || !isOneOf(value.status, RUN_STATUSES)) {
    return null;
  }
  const base = {
    id: value.id,
    startedAt: readNumber(value.startedAt, 0),
    updatedAt: readNumber(value.updatedAt, 0),
    status: value.status,
    completedAt: readNullableNumber(value.completedAt),
  };
  const timing = {
    partnerDueAt: readNullableNumber(value.partnerDueAt),
    partnerAnsweredAt: readNullableNumber(value.partnerAnsweredAt),
  };
  switch (value.kind) {
    case "this_or_that":
    case "would_you_rather":
      return {
        ...base,
        kind: value.kind,
        questionIds: readStringList(value.questionIds),
        rounds: readList(value.rounds, parseChoiceRound),
      };
    case "two_truths": {
      const statements = readStringList(value.statements);
      const lieIndex = readNumber(value.lieIndex, -1);
      if (statements[lieIndex] === undefined) return null;
      const guess = readNullableNumber(value.guess);
      return { ...base, kind: "two_truths", statements, lieIndex, guess };
    }
    case "guess_me":
      return {
        ...base,
        kind: "guess_me",
        questionIds: readStringList(value.questionIds),
        rounds: readList(value.rounds, parseGuessMeRound),
      };
    case "our_questions":
    case "campus_memory":
      if (!isString(value.questionId) || !isString(value.mine)) return null;
      return {
        ...base,
        ...timing,
        kind: value.kind,
        questionId: value.questionId,
        mine: value.mine,
        theirs: isString(value.theirs) ? value.theirs : null,
      };
    case "first_hangout": {
      const mine = parsePicks(value.mine);
      if (!mine) return null;
      return { ...base, ...timing, kind: "first_hangout", mine, theirs: parsePicks(value.theirs) };
    }
    case "campus_bingo":
      return {
        ...base,
        ...timing,
        kind: "campus_bingo",
        mine: readStringList(value.mine),
        theirs: Array.isArray(value.theirs) ? readStringList(value.theirs) : null,
      };
    case "song_swap":
      if (!isString(value.mine)) return null;
      return {
        ...base,
        ...timing,
        kind: "song_swap",
        mine: value.mine,
        theirs: isString(value.theirs) ? value.theirs : null,
      };
    case "movie_pick":
      return {
        ...base,
        kind: "movie_pick",
        rounds: readList(value.rounds, parseMoviePickRound),
        chosenId: isString(value.chosenId) ? value.chosenId : null,
      };
    default:
      return null;
  }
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

// ------------------------------------------------------------ music & movie

function parseQueueItem(value: unknown): QueueItem | null {
  if (!isRecord(value) || !isString(value.id) || !isString(value.trackId)) return null;
  return {
    id: value.id,
    trackId: value.trackId,
    addedBy: readOneOf(value.addedBy, PARTICIPANTS, "me"),
    addedAt: readNumber(value.addedAt, 0),
  };
}

function parseTrackReaction(value: unknown): TrackReaction | null {
  if (
    !isRecord(value) ||
    !isString(value.trackId) ||
    !isOneOf(value.from, PARTICIPANTS) ||
    !isOneOf(value.emoji, MUSIC_REACTIONS)
  ) {
    return null;
  }
  return { trackId: value.trackId, from: value.from, emoji: value.emoji, at: readNumber(value.at, 0) };
}

function parseMusic(value: unknown): DuoMusicState {
  const record = isRecord(value) ? value : {};
  const queue = readList(record.queue, parseQueueItem);
  const current = isString(record.currentItemId) ? record.currentItemId : null;
  return {
    queue,
    currentItemId: queue.some((item) => item.id === current) ? current : (queue[0]?.id ?? null),
    positionMs: Math.max(0, readNumber(record.positionMs, 0)),
    reactions: readList(record.reactions, parseTrackReaction),
    // Nobody is listening along after a reload: playback never resumes by itself.
    partnerListening: false,
  };
}

function parseMovie(value: unknown): DuoMovieState {
  const record = isRecord(value) ? value : {};
  return {
    movieId: isString(record.movieId) ? record.movieId : null,
    positionMs: Math.max(0, readNumber(record.positionMs, 0)),
    subtitles: readBoolean(record.subtitles, true),
    partnerWatching: false,
    sceneDiscussed: readBoolean(record.sceneDiscussed, false),
  };
}

// ------------------------------------------------ invitations and partner events

function parseInvitation(value: unknown): DuoInvitation | null {
  if (!isRecord(value) || !isString(value.id) || !isOneOf(value.from, PARTICIPANTS)) return null;
  const room = readRoom(value.room);
  if (!room) return null;
  const createdAt = readNumber(value.createdAt, 0);
  return {
    id: value.id,
    from: value.from,
    room,
    activity: readKind(value.activity),
    createdAt,
    status: readOneOf(value.status, INVITATION_STATUSES, "expired"),
    respondedAt: readNullableNumber(value.respondedAt),
    expiresAt: readNumber(value.expiresAt, createdAt),
  };
}

function parsePartnerEvent(value: unknown): PartnerEvent | null {
  if (!isRecord(value) || !isFiniteNumber(value.dueAt)) return null;
  const dueAt = value.dueAt;
  switch (value.type) {
    case "join_room": {
      const room = readRoom(value.room);
      return room ? { type: "join_room", room, dueAt } : null;
    }
    case "media_follow":
      return isOneOf(value.media, ["music", "movie"] as const) && typeof value.playing === "boolean"
        ? { type: "media_follow", media: value.media, playing: value.playing, dueAt }
        : null;
    case "track_reaction":
      return isString(value.trackId) && isOneOf(value.emoji, MUSIC_REACTIONS)
        ? { type: "track_reaction", trackId: value.trackId, emoji: value.emoji, dueAt }
        : null;
    case "queue_add":
      return isString(value.trackId) ? { type: "queue_add", trackId: value.trackId, dueAt } : null;
    case "message_reaction":
      return isString(value.messageId) && isOneOf(value.emoji, MESSAGE_REACTIONS)
        ? { type: "message_reaction", messageId: value.messageId, emoji: value.emoji, dueAt }
        : null;
    case "invite": {
      const room = readRoom(value.room);
      return room ? { type: "invite", room, activity: readKind(value.activity), dueAt } : null;
    }
    case "invitation_seen":
      return isString(value.invitationId)
        ? { type: "invitation_seen", invitationId: value.invitationId, dueAt }
        : null;
    case "invitation_response":
      return isString(value.invitationId) && typeof value.accept === "boolean"
        ? { type: "invitation_response", invitationId: value.invitationId, accept: value.accept, dueAt }
        : null;
    default:
      return null;
  }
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

/** Presence and following along are live, so they don't survive a reload. */
const LIVE_EVENTS: ReadonlySet<PartnerEvent["type"]> = new Set(["join_room", "media_follow"]);

export function parseDuo(value: unknown): Duo | null {
  if (!isRecord(value) || !isString(value.id) || !isString(value.profileId)) return null;
  const createdAt = readNumber(value.createdAt, 0);
  const lastSeenAt = readNumber(value.lastSeenAt, 0);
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
    messages: readList(value.messages, parseMessage),
    runs: readList(value.runs, parseRun),
    moments: readList(value.moments, parseMoment),
    starter: parseStarter(value.starter),
    savedPlanRunId: isString(value.savedPlanRunId) ? value.savedPlanRunId : null,
    pendingReply: parsePendingReply(value.pendingReply),
    partnerReplies: readNumber(value.partnerReplies, 0),
    music: parseMusic(value.music),
    movie: parseMovie(value.movie),
    invitations: readList(value.invitations, parseInvitation),
    partnerEvents: readList(value.partnerEvents, parsePartnerEvent)
      .filter((event) => !LIVE_EVENTS.has(event.type))
      .sort((a, b) => a.dueAt - b.dueAt),
    partnerRoom: null,
    roomVisits: parseRoomVisits(value.roomVisits),
  };
}
