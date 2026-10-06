// Rooms, as pure transitions on one Duo: coming and going, the Music Room's queue
// and reactions, the Movie Room's screening, invitations, and reactions on
// messages. Where the other person is comes from the server (presence). Until
// Phase 15 shares the rooms through the server, what happens here stays on this
// device, and nothing in it acts for the other person.
import { STARTER_QUEUE } from "@/data/music";
import { songLovedMoment, songLovedStarter } from "@/lib/activities";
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
import { withMoment } from "./model";

/** Invitations wait this long for an answer, then expire. */
export const INVITATION_TTL_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- visits

/** The viewer opened a room (for "Continue" and the rooms' order). */
export function enterRoom(duo: Duo, room: DuoRoomId, now: number): Duo {
  return { ...duo, roomVisits: { ...duo.roomVisits, [room]: now } };
}

// ------------------------------------------------------------ Music Room

function queueItem(trackId: string, addedBy: Participant, now: number): QueueItem {
  return { id: newId("q", now), trackId, addedBy, addedAt: now };
}

/** A new Duo's queue starts with the demo catalogue's first songs (added on this device). */
export function ensureQueue(duo: Duo, now: number): Duo {
  if (duo.music.queue.length > 0) return duo;
  const queue = STARTER_QUEUE.map((trackId) => queueItem(trackId, "me", now));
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

/** Adds a song to the queue. */
export function addToQueue(duo: Duo, trackId: string, now: number): Duo {
  if (duo.music.queue.some((item) => item.trackId === trackId)) return duo;
  const item = queueItem(trackId, "me", now);
  return {
    ...duo,
    lastActivityAt: now,
    music: {
      ...duo.music,
      queue: [...duo.music.queue, item],
      currentItemId: duo.music.currentItemId ?? item.id,
    },
  };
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
 * Reacts to a song (the same emoji again takes it back). When both of you have
 * reacted, that makes a moment.
 */
export function reactToTrack(duo: Duo, trackId: string, emoji: MusicReactionEmoji, now: number): Duo {
  const existing = reactionsFor(duo, trackId, "me");
  const others = duo.music.reactions.filter((r) => !(r.trackId === trackId && r.from === "me"));
  const reactions =
    existing?.emoji === emoji ? others : [...others, { trackId, from: "me" as const, emoji, at: now }];
  const next: Duo = { ...duo, music: { ...duo.music, reactions } };
  if (existing?.emoji === emoji) return next;
  return withBothLoved(next, trackId, now);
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
 * "That scene…": the viewer reacted to the movie's big moment. The shared moment
 * ("you both reacted") needs the other person's own reaction, which Phase 15
 * brings through the server.
 */
export function discussScene(duo: Duo, movieId: string): Duo {
  if (!movieById(movieId) || duo.movie.sceneDiscussed) return duo;
  return { ...duo, movie: { ...duo.movie, sceneDiscussed: true } };
}

// ----------------------------------------------------------- invitations

/** An invitation to a room (it reaches the other person once Phase 15 sends it). */
export function sendInvitation(
  duo: Duo,
  room: DuoRoomId,
  activity: ActivityKind | null,
  now: number,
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
  const next: Duo = { ...duo, invitations: [...duo.invitations, invitation], lastActivityAt: now };
  return { duo: next, invitationId: invitation.id };
}

/** The viewer's answer to an invitation from the partner: join, or later. */
export function respondToInvitation(duo: Duo, invitationId: string, accept: boolean, now: number): Duo {
  const invitation = duo.invitations.find((inv) => inv.id === invitationId && inv.from === "them");
  if (!invitation || invitation.status !== "pending") return duo;
  return {
    ...duo,
    invitations: duo.invitations.map((inv) =>
      inv.id === invitationId
        ? { ...inv, status: accept ? "accepted" : "declined", respondedAt: now }
        : inv,
    ),
  };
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

