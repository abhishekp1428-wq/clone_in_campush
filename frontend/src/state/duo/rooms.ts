// Rooms, as pure transitions on one Duo: coming and going (and the partner
// joining), the Music Room's queue and reactions, the Movie Room's screening,
// invitations, and reactions on messages. The partner's side is scheduled as
// PartnerEvents and applied by the scheduler when due.
import { STARTER_QUEUE } from "@/data/music";
import { songLovedMoment, songLovedStarter, sceneStarter } from "@/lib/activities";
import { newId } from "@/lib/ids";
import { movieById, trackById } from "@/lib/media";
import type {
  ActivityKind,
  Duo,
  DuoInvitation,
  DuoRoomId,
  MessageReactionEmoji,
  MusicReactionEmoji,
  Participant,
  QueueItem,
  TrackReaction,
} from "@/types";
import { schedule, unschedule, withMoment } from "./model";

/** Invitations wait this long for an answer, then expire. */
export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

// -------------------------------------------------------------- presence

/**
 * The viewer opened a room. A live partner joins shortly after (`joinInMs`);
 * one who answers later isn't around (`joinInMs` null).
 */
export function enterRoom(duo: Duo, room: DuoRoomId, now: number, joinInMs: number | null): Duo {
  let next: Duo = { ...duo, roomVisits: { ...duo.roomVisits, [room]: now } };
  if (joinInMs !== null && next.partnerRoom !== room) {
    next = unschedule(next, (event) => event.type !== "join_room");
    next = schedule(next, { type: "join_room", room, dueAt: now + joinInMs });
  }
  return next;
}

/** The viewer left a room; the partner (simulated) leaves with them. */
export function leaveRoom(duo: Duo, room: DuoRoomId): Duo {
  let next = unschedule(
    duo,
    (event) =>
      !(event.type === "join_room" && event.room === room) &&
      !(event.type === "media_follow" && event.media === (room === "movie" ? "movie" : "music")),
  );
  if (next.partnerRoom === room) next = { ...next, partnerRoom: null };
  if (room === "music" && next.music.partnerListening) {
    next = { ...next, music: { ...next.music, partnerListening: false } };
  }
  if (room === "movie" && next.movie.partnerWatching) {
    next = { ...next, movie: { ...next.movie, partnerWatching: false } };
  }
  return next;
}

// ------------------------------------------------------------ Music Room

function queueItem(trackId: string, addedBy: Participant, now: number): QueueItem {
  return { id: newId("q", now), trackId, addedBy, addedAt: now };
}

/** A new Duo's queue starts with a song from each of you. */
export function ensureQueue(duo: Duo, partnerPick: string | null, now: number): Duo {
  if (duo.music.queue.length > 0) return duo;
  const theirs = partnerPick ?? STARTER_QUEUE[0] ?? null;
  const mine = STARTER_QUEUE.find((id) => id !== theirs) ?? null;
  const queue = [
    ...(theirs ? [queueItem(theirs, "them", now - 60_000)] : []),
    ...(mine ? [queueItem(mine, "me", now)] : []),
  ];
  return {
    ...duo,
    music: { ...duo.music, queue, currentItemId: queue[0]?.id ?? null, positionMs: 0 },
  };
}

export function playQueueItem(duo: Duo, itemId: string): Duo {
  if (!duo.music.queue.some((item) => item.id === itemId)) return duo;
  return { ...duo, music: { ...duo.music, currentItemId: itemId, positionMs: 0 } };
}

export function saveMusicPosition(duo: Duo, positionMs: number): Duo {
  const rounded = Math.round(positionMs);
  return rounded === duo.music.positionMs ? duo : { ...duo, music: { ...duo.music, positionMs: rounded } };
}

/**
 * Adds a song to the queue. The partner may add one back a moment later
 * (`reply`), which keeps the queue feeling shared.
 */
export function addToQueue(
  duo: Duo,
  trackId: string,
  now: number,
  reply: { trackId: string; inMs: number } | null,
): Duo {
  if (duo.music.queue.some((item) => item.trackId === trackId)) return duo;
  const item = queueItem(trackId, "me", now);
  let next: Duo = {
    ...duo,
    lastActivityAt: now,
    music: {
      ...duo.music,
      queue: [...duo.music.queue, item],
      currentItemId: duo.music.currentItemId ?? item.id,
    },
  };
  const alreadyReplying = next.partnerEvents.some((event) => event.type === "queue_add");
  if (reply && !alreadyReplying && reply.trackId !== trackId) {
    next = schedule(next, { type: "queue_add", trackId: reply.trackId, dueAt: now + reply.inMs });
  }
  return next;
}

function reactionsFor(duo: Duo, trackId: string, from: Participant): TrackReaction | undefined {
  return duo.music.reactions.find((r) => r.trackId === trackId && r.from === from);
}

/** When both of you reacted to a song: "You both loved Midnight Drive." */
function withBothLoved(duo: Duo, trackId: string, now: number): Duo {
  if (!reactionsFor(duo, trackId, "me") || !reactionsFor(duo, trackId, "them")) return duo;
  const track = trackById(trackId);
  if (!track) return duo;
  const before = duo.moments.length;
  const next = withMoment(
    duo,
    { room: "music", type: "song_loved", runId: `song:${trackId}`, ...songLovedMoment(track) },
    now,
  );
  return next.moments.length > before ? { ...next, starter: songLovedStarter(track) } : next;
}

/**
 * Reacts to a song (the same emoji again takes it back). If the partner likes
 * it too they react a moment later (`partner`), and that makes a moment.
 */
export function reactToTrack(
  duo: Duo,
  trackId: string,
  emoji: MusicReactionEmoji,
  now: number,
  partner: { emoji: MusicReactionEmoji; inMs: number } | null,
): Duo {
  const existing = reactionsFor(duo, trackId, "me");
  const others = duo.music.reactions.filter((r) => !(r.trackId === trackId && r.from === "me"));
  const reactions =
    existing?.emoji === emoji ? others : [...others, { trackId, from: "me" as const, emoji, at: now }];
  let next: Duo = { ...duo, music: { ...duo.music, reactions } };
  if (existing?.emoji === emoji) return next;
  const partnerPending = next.partnerEvents.some(
    (event) => event.type === "track_reaction" && event.trackId === trackId,
  );
  if (partner && !reactionsFor(next, trackId, "them") && !partnerPending) {
    next = schedule(next, { type: "track_reaction", trackId, emoji: partner.emoji, dueAt: now + partner.inMs });
  }
  return withBothLoved(next, trackId, now);
}

/** Applies a partner reaction to a song (from the scheduler). */
export function partnerReactsToTrack(duo: Duo, trackId: string, emoji: MusicReactionEmoji, at: number): Duo {
  if (reactionsFor(duo, trackId, "them")) return duo;
  const next: Duo = {
    ...duo,
    music: { ...duo.music, reactions: [...duo.music.reactions, { trackId, from: "them", emoji, at }] },
  };
  return withBothLoved(next, trackId, at);
}

/** Adds the partner's song to the queue (from the scheduler). */
export function partnerQueues(duo: Duo, trackId: string, at: number): Duo {
  if (duo.music.queue.some((item) => item.trackId === trackId)) return duo;
  return {
    ...duo,
    lastActivityAt: at,
    music: { ...duo.music, queue: [...duo.music.queue, queueItem(trackId, "them", at)] },
  };
}

/**
 * The viewer played or paused. A partner who's in the room follows along a
 * moment later; one who likes the song may react to it while it plays.
 */
export function mediaChanged(
  duo: Duo,
  media: "music" | "movie",
  playing: boolean,
  now: number,
  follow: { inMs: number; reaction: { trackId: string; emoji: MusicReactionEmoji; inMs: number } | null } | null,
): Duo {
  let next = unschedule(duo, (event) => !(event.type === "media_follow" && event.media === media));
  const room: DuoRoomId = media === "music" ? "music" : "movie";
  // They count as in the room once they're on their way there.
  const joining = next.partnerEvents.some(
    (event) => event.type === "join_room" && event.room === room,
  );
  if (!follow || (next.partnerRoom !== room && !joining)) return next;
  // If they're still on their way, they follow just after they arrive.
  const join = next.partnerEvents.find((event) => event.type === "join_room" && event.room === room);
  const at = Math.max(now + follow.inMs, join ? join.dueAt + 300 : 0);
  next = schedule(next, { type: "media_follow", media, playing, dueAt: at });
  const reaction = follow.reaction;
  if (playing && reaction && !reactionsFor(next, reaction.trackId, "them")) {
    const pending = next.partnerEvents.some(
      (event) => event.type === "track_reaction" && event.trackId === reaction.trackId,
    );
    if (!pending) {
      next = schedule(next, {
        type: "track_reaction",
        trackId: reaction.trackId,
        emoji: reaction.emoji,
        dueAt: now + reaction.inMs,
      });
    }
  }
  return next;
}

// ------------------------------------------------------------ Movie Room

export function saveMoviePosition(duo: Duo, positionMs: number): Duo {
  const rounded = Math.round(positionMs);
  return rounded === duo.movie.positionMs ? duo : { ...duo, movie: { ...duo.movie, positionMs: rounded } };
}

export function setSubtitles(duo: Duo, on: boolean): Duo {
  return duo.movie.subtitles === on ? duo : { ...duo, movie: { ...duo.movie, subtitles: on } };
}

/** Start again with a new pick ("Try something else"). */
export function clearMovie(duo: Duo): Duo {
  return { ...duo, movie: { ...duo.movie, movieId: null, positionMs: 0, sceneDiscussed: false } };
}

/**
 * "That scene…": you both reacted to the movie's big moment. Keeps the moment
 * and leaves a starter for the conversation.
 */
export function discussScene(duo: Duo, movieId: string, now: number): Duo {
  const movie = movieById(movieId);
  if (!movie || duo.movie.sceneDiscussed) return duo;
  const next = withMoment(
    { ...duo, movie: { ...duo.movie, sceneDiscussed: true } },
    {
      room: "movie",
      type: "movie_night",
      runId: `scene:${movieId}`,
      title: `You both reacted to ${movie.moment.label}.`,
      detail: `${movie.title} · Movie Room`,
    },
    now,
  );
  return { ...next, starter: sceneStarter(movie) };
}

// ----------------------------------------------------------- invitations

/**
 * Invites the partner to a room. It's delivered (pending) almost at once; a
 * live partner answers within seconds, a "later" one after a while.
 */
export function sendInvitation(
  duo: Duo,
  room: DuoRoomId,
  activity: ActivityKind | null,
  now: number,
  partner: { accept: boolean; seenInMs: number; respondInMs: number },
): { duo: Duo; invitationId: string } {
  // One open invitation per room at a time.
  const open = duo.invitations.find(
    (inv) => inv.from === "me" && inv.room === room && (inv.status === "sent" || inv.status === "pending"),
  );
  if (open) return { duo, invitationId: open.id };
  const invitation: DuoInvitation = {
    id: newId("inv", now),
    from: "me",
    room,
    activity,
    createdAt: now,
    status: "sent",
    respondedAt: null,
    expiresAt: now + INVITATION_TTL_MS,
  };
  let next: Duo = { ...duo, invitations: [...duo.invitations, invitation], lastActivityAt: now };
  next = schedule(next, { type: "invitation_seen", invitationId: invitation.id, dueAt: now + partner.seenInMs });
  next = schedule(next, {
    type: "invitation_response",
    invitationId: invitation.id,
    accept: partner.accept,
    dueAt: now + partner.respondInMs,
  });
  return { duo: next, invitationId: invitation.id };
}

/** The viewer's answer to an invitation from the partner: join, or later. */
export function respondToInvitation(duo: Duo, invitationId: string, accept: boolean, now: number): Duo {
  const invitation = duo.invitations.find((inv) => inv.id === invitationId && inv.from === "them");
  if (!invitation || invitation.status !== "pending") return duo;
  return {
    ...duo,
    // Joining puts you in the room they're already in.
    partnerRoom: accept ? invitation.room : duo.partnerRoom,
    invitations: duo.invitations.map((inv) =>
      inv.id === invitationId
        ? { ...inv, status: accept ? "accepted" : "declined", respondedAt: now }
        : inv,
    ),
  };
}

/** After your first finished activity, the partner invites you somewhere (once). */
export function maybeScheduleInvite(duo: Duo, room: DuoRoomId, now: number, inMs: number): Duo {
  const finished = duo.runs.some((run) => run.status === "completed");
  const invited = duo.invitations.some((inv) => inv.from === "them");
  const queued = duo.partnerEvents.some((event) => event.type === "invite");
  if (!finished || invited || queued) return duo;
  return schedule(duo, { type: "invite", room, activity: null, dueAt: now + inMs });
}

// ------------------------------------------------------ message reactions

/** Reacts to a message (the same emoji again takes it back). */
export function reactToMessage(duo: Duo, messageId: string, emoji: MessageReactionEmoji, now: number): Duo {
  return {
    ...duo,
    messages: duo.messages.map((message) => {
      if (message.id !== messageId) return message;
      const existing = message.reactions.find((r) => r.from === "me");
      const others = message.reactions.filter((r) => r.from !== "me");
      return {
        ...message,
        reactions: existing?.emoji === emoji ? others : [...others, { emoji, from: "me", at: now }],
      };
    }),
  };
}

export function partnerReactsToMessage(duo: Duo, messageId: string, emoji: MessageReactionEmoji, at: number): Duo {
  return {
    ...duo,
    messages: duo.messages.map((message) =>
      message.id === messageId && !message.reactions.some((r) => r.from === "them")
        ? { ...message, reactions: [...message.reactions, { emoji, from: "them", at }] }
        : message,
    ),
  };
}
