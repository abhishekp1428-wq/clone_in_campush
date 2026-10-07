import type {
  ActivityKind,
  DuoId,
  DuoInvitation,
  DuoRoomId,
  MusicReactionEmoji,
  QueueItem,
  SceneReaction,
  SceneReactionKind,
  SharedPlayback,
  TrackReaction,
} from "@/types";

/** A moment the rooms kept (both loved a song, both reacted to "that scene"). */
export interface RoomMoment {
  id: string;
  createdAt: number;
}

/** The music's or the film's shared playback, with what it plays. */
export interface MusicPlayback {
  itemId: string | null;
  playback: SharedPlayback;
}

export interface MoviePlayback {
  movieId: string | null;
  playback: SharedPlayback;
}

export interface MediaStates {
  music: MusicPlayback;
  movie: MoviePlayback;
}

/** Everything shared in a Duo's rooms, as the student sees it. */
export interface Rooms {
  invitations: DuoInvitation[];
  queue: QueueItem[];
  trackReactions: TrackReaction[];
  sceneReactions: SceneReaction[];
  media: MediaStates;
}

export interface TrackReactions {
  trackId: string;
  reactions: TrackReaction[];
  moment: RoomMoment | null;
}

export interface SceneReactions {
  movieId: string;
  reactions: SceneReaction[];
  moment: RoomMoment | null;
}

/** One change to the shared playback (see the server's MediaCommand). */
export type MediaCommand =
  | { action: "play" | "pause"; positionMs?: number }
  | { action: "seek"; positionMs: number }
  | { action: "select"; itemId: string }
  | { action: "next"; fromItemId: string }
  | { action: "clear" };

/**
 * The command as the server takes it: positions in whole milliseconds (a
 * player's clock gives fractions, which the server refuses).
 */
export function wholeMs(command: MediaCommand): MediaCommand {
  if ((command.action === "play" || command.action === "pause") && command.positionMs !== undefined) {
    return { ...command, positionMs: Math.round(command.positionMs) };
  }
  if (command.action === "seek") return { ...command, positionMs: Math.round(command.positionMs) };
  return command;
}

/**
 * A Duo's rooms on the server: invitations, the shared queue, reactions and
 * playback. Failures are ApiErrors: `duo_not_found` (404), `duo_ended` (410),
 * `invitation_waiting` (409: they invited you there first), `invitation_expired`
 * (410), `not_watching` (409), `nothing_to_play` (409), `rate_limited`.
 */
export interface RoomsService {
  rooms(duoId: DuoId): Promise<Rooms>;
  media(duoId: DuoId): Promise<MediaStates>;
  command(duoId: DuoId, media: "music" | "movie", command: MediaCommand): Promise<MediaStates>;
  invite(duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null): Promise<DuoInvitation>;
  respond(duoId: DuoId, invitationId: string, accept: boolean): Promise<DuoInvitation>;
  seen(duoId: DuoId, invitationId: string): Promise<DuoInvitation>;
  addToQueue(duoId: DuoId, trackId: string): Promise<QueueItem>;
  reactToTrack(duoId: DuoId, trackId: string, emoji: MusicReactionEmoji | null): Promise<TrackReactions>;
  reactToScene(duoId: DuoId, movieId: string, reaction: SceneReactionKind): Promise<SceneReactions>;
}
