// Rooms, as pure transitions on one Duo. What's shared (invitations, the music
// queue, reactions, which film, and play/pause/seek) is the server's: these merge
// what it says. This device keeps only its own: which rooms the viewer opened
// (for "Continue") and whether it shows subtitles.
import { sceneStarter, songLovedMoment, songLovedStarter } from "@/lib/activities";
import { movieById, trackById, trackOf } from "@/lib/media";
import { positionNow } from "@/lib/playback";
import type { MediaCommand, MediaStates, RoomMoment, Rooms } from "@/services/rooms/RoomsService";
import type {
  Duo,
  DuoInvitation,
  DuoRoomId,
  QueueItem,
  SceneReaction,
  SharedPlayback,
  TrackReaction,
} from "@/types";

// ---------------------------------------------------------------- visits

/** The viewer opened a room (for "Continue" and the rooms' order). */
export function enterRoom(duo: Duo, room: DuoRoomId, now: number): Duo {
  return { ...duo, roomVisits: { ...duo.roomVisits, [room]: now } };
}

// -------------------------------------------------------- the whole rooms

/** Everything in the rooms as the server just listed it (the Duo opened). */
export function withRooms(duo: Duo, rooms: Rooms): Duo {
  const next: Duo = {
    ...duo,
    invitations: rooms.invitations,
    music: { ...duo.music, queue: rooms.queue, reactions: rooms.trackReactions },
    movie: { ...duo.movie, sceneReactions: rooms.sceneReactions },
  };
  return withMedia(next, rooms.media);
}

// ------------------------------------------------------------ invitations

/** One invitation as the server showed it (new, seen, answered, expired). */
export function withInvitation(duo: Duo, invitation: DuoInvitation): Duo {
  const known = duo.invitations.some((existing) => existing.id === invitation.id);
  return {
    ...duo,
    lastActivityAt: Math.max(duo.lastActivityAt, invitation.respondedAt ?? invitation.createdAt),
    invitations: known
      ? duo.invitations.map((existing) => (existing.id === invitation.id ? invitation : existing))
      : [invitation, ...duo.invitations],
  };
}

// ------------------------------------------------------------- the music

/** Songs that joined the shared queue. */
export function withQueueItems(duo: Duo, items: readonly QueueItem[]): Duo {
  const known = new Set(duo.music.queue.map((item) => item.id));
  const fresh = items.filter((item) => !known.has(item.id));
  if (fresh.length === 0) return duo;
  return { ...duo, music: { ...duo.music, queue: [...duo.music.queue, ...fresh] } };
}

/** Both members' reactions to one song, and its moment once both reacted. */
export function withTrackReactions(
  duo: Duo,
  trackId: string,
  reactions: readonly TrackReaction[],
  moment: RoomMoment | null,
): Duo {
  const others = duo.music.reactions.filter((reaction) => reaction.trackId !== trackId);
  const next: Duo = { ...duo, music: { ...duo.music, reactions: [...others, ...reactions] } };
  return moment ? withSongLoved(next, trackId, moment) : next;
}

/** "You both loved Midnight Drive." (the server kept it; this words it, once). */
function withSongLoved(duo: Duo, trackId: string, moment: RoomMoment): Duo {
  const source = `song:${trackId}`;
  const track = trackById(trackId) ?? trackOf(duo.music.queue.find((item) => item.trackId === trackId));
  if (!track || duo.moments.some((existing) => existing.runId === source)) return duo;
  return {
    ...duo,
    lastActivityAt: Math.max(duo.lastActivityAt, moment.createdAt),
    moments: [
      ...duo.moments,
      { id: moment.id, room: "music", type: "song_loved", runId: source, createdAt: moment.createdAt, ...songLovedMoment(track) },
    ],
    starter: songLovedStarter(track),
  };
}

// ------------------------------------------------------------- the movie

/** Both members' "That scene…" for one film, and its moment once both reacted. */
export function withSceneReactions(
  duo: Duo,
  movieId: string,
  reactions: readonly SceneReaction[],
  moment: RoomMoment | null,
): Duo {
  const others = duo.movie.sceneReactions.filter((reaction) => reaction.movieId !== movieId);
  const next: Duo = { ...duo, movie: { ...duo.movie, sceneReactions: [...others, ...reactions] } };
  return moment ? withSceneMoment(next, movieId, moment) : next;
}

function withSceneMoment(duo: Duo, movieId: string, moment: RoomMoment): Duo {
  const source = `scene:${movieId}`;
  const movie = movieById(movieId);
  if (!movie || duo.moments.some((existing) => existing.runId === source)) return duo;
  return {
    ...duo,
    lastActivityAt: Math.max(duo.lastActivityAt, moment.createdAt),
    moments: [
      ...duo.moments,
      {
        id: moment.id,
        room: "movie",
        type: "movie_night",
        runId: source,
        createdAt: moment.createdAt,
        title: `You both reacted to ${movie.moment.label}.`,
        detail: `${movie.title} · Movie Room`,
      },
    ],
    starter: sceneStarter(movie),
  };
}

/** The viewer's own choice on this device. */
export function setSubtitles(duo: Duo, on: boolean): Duo {
  return duo.movie.subtitles === on ? duo : { ...duo, movie: { ...duo.movie, subtitles: on } };
}

// ------------------------------------------------------- shared playback

/** The newer of two playbacks (the higher version). */
function newer(current: SharedPlayback, incoming: SharedPlayback): boolean {
  return incoming.version > current.version;
}

/** The music's shared playback, if newer than the one kept (or always, `force`). */
export function withMusicPlayback(
  duo: Duo,
  itemId: string | null,
  playback: SharedPlayback,
  { force = false }: { force?: boolean } = {},
): Duo {
  if (!force && !newer(duo.music.playback, playback)) return duo;
  return { ...duo, music: { ...duo.music, currentItemId: itemId, playback } };
}

/** The film's shared playback (and which film), if newer than the one kept (or always, `force`). */
export function withMoviePlayback(
  duo: Duo,
  movieId: string | null,
  playback: SharedPlayback,
  { force = false }: { force?: boolean } = {},
): Duo {
  if (!force && !newer(duo.movie.playback, playback)) return duo;
  return { ...duo, movie: { ...duo.movie, movieId, playback } };
}

export function withMedia(duo: Duo, media: MediaStates, options: { force?: boolean } = {}): Duo {
  return withMoviePlayback(
    withMusicPlayback(duo, media.music.itemId, media.music.playback, options),
    media.movie.movieId,
    media.movie.playback,
    options,
  );
}

/** How long the current song or film is (0: nothing chosen). */
export function lengthOf(duo: Duo, media: "music" | "movie"): number {
  if (media === "movie") return movieById(duo.movie.movieId)?.screeningMs ?? 0;
  const item = duo.music.queue.find((entry) => entry.id === duo.music.currentItemId);
  return trackOf(item)?.durationMs ?? 0;
}

/**
 * The viewer's own command, shown at once as the next version. The server's
 * state for it carries that version or a higher one, so it replaces this; one
 * from the other person that got there first is overtaken by ours, as on the server.
 */
export function withCommand(duo: Duo, media: "music" | "movie", command: MediaCommand, now: number): Duo {
  const current = media === "music" ? duo.music.playback : duo.movie.playback;
  const length = lengthOf(duo, media);
  const here = positionNow(current, length, now);
  const clamp = (position: number | undefined) => Math.max(0, Math.min(position ?? here, length));
  const next = (changes: Partial<SharedPlayback>): SharedPlayback => ({
    ...current,
    positionMs: here,
    ...changes,
    at: now,
    version: current.version + 1,
    by: "me",
  });
  switch (command.action) {
    case "play":
    case "pause":
      return media === "music"
        ? withMusicPlayback(duo, duo.music.currentItemId, next({ playing: command.action === "play", positionMs: clamp(command.positionMs) }))
        : withMoviePlayback(duo, duo.movie.movieId, next({ playing: command.action === "play", positionMs: clamp(command.positionMs) }));
    case "seek":
      return media === "music"
        ? withMusicPlayback(duo, duo.music.currentItemId, next({ positionMs: clamp(command.positionMs) }))
        : withMoviePlayback(duo, duo.movie.movieId, next({ positionMs: clamp(command.positionMs) }));
    case "select":
      return withMusicPlayback(duo, command.itemId, next({ positionMs: 0 }));
    case "next": {
      if (duo.music.currentItemId !== command.fromItemId) return duo;
      const ids = duo.music.queue.map((item) => item.id);
      const at = ids.indexOf(command.fromItemId);
      const following = ids[at + 1];
      return following
        ? withMusicPlayback(duo, following, next({ positionMs: 0 }))
        : withMusicPlayback(duo, ids[0] ?? null, next({ positionMs: 0, playing: false }));
    }
    case "clear":
      return withMoviePlayback(duo, null, next({ positionMs: 0, playing: false }));
  }
}
