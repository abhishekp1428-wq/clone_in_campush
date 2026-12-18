import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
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
import type {
  MediaCommand,
  MediaStates,
  RoomMoment,
  Rooms,
  RoomsService,
  SceneReactions,
  TrackReactions,
} from "./RoomsService";

type Schemas = components["schemas"];

const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

/**
 * The server's playback on this device's clock. While playing, the position at
 * `effectiveAt` moves on with time: `serverTime` says what time it is on the
 * server now, so `effectiveAt` happened `serverTime - effectiveAt` ago here too.
 */
export function toPlayback(dto: Schemas["MediaStateOut"], receivedAt = Date.now()): SharedPlayback {
  const ago = Date.parse(dto.serverTime) - Date.parse(dto.effectiveAt);
  return {
    playing: dto.playing,
    positionMs: dto.positionMs,
    at: receivedAt - Math.max(0, ago),
    version: dto.version,
    by: dto.updatedBy ?? null,
  };
}

export function toMediaStates(dto: Schemas["MediaStatesOut"], receivedAt = Date.now()): MediaStates {
  return {
    music: { itemId: dto.music.itemId ?? null, playback: toPlayback(dto.music, receivedAt) },
    movie: { movieId: dto.movie.movieId ?? null, playback: toPlayback(dto.movie, receivedAt) },
  };
}

export function toInvitation(dto: Schemas["InvitationOut"]): DuoInvitation {
  return {
    id: dto.id,
    from: dto.from,
    room: dto.room,
    activity: dto.activity ?? null,
    createdAt: Date.parse(dto.createdAt),
    status: dto.status,
    respondedAt: time(dto.respondedAt),
    expiresAt: Date.parse(dto.expiresAt),
  };
}

export function toQueueItem(dto: Schemas["QueueItemOut"]): QueueItem {
  return {
    id: dto.id,
    trackId: dto.trackId,
    addedBy: dto.addedBy ?? null,
    addedAt: Date.parse(dto.addedAt),
    ...(dto.source === "itunes"
      ? { itunes: { id: dto.sourceTrackId, title: dto.track.title, artist: dto.track.artist, durationMs: dto.track.durationMs, artworkUrl: dto.track.artworkUrl ?? "", link: dto.track.link ?? "" } }
      : dto.trackId.startsWith("es:")
      ? {
          stream: {
            title: dto.track.title,
            artist: dto.track.artist,
            durationMs: dto.track.durationMs,
          },
        }
      : {}),
  };
}

export function toTrackReaction(dto: Schemas["TrackReactionOut"]): TrackReaction {
  return { trackId: dto.trackId, from: dto.from, emoji: dto.emoji, at: Date.parse(dto.at) };
}

export function toSceneReaction(dto: Schemas["SceneReactionOut"]): SceneReaction {
  return { movieId: dto.movieId, from: dto.from, reaction: dto.reaction, at: Date.parse(dto.at) };
}

function toMoment(dto: Schemas["MomentOut"] | null | undefined): RoomMoment | null {
  return dto ? { id: dto.id, createdAt: Date.parse(dto.createdAt) } : null;
}

export function toTrackReactions(dto: Schemas["TrackReactionsOut"]): TrackReactions {
  return {
    trackId: dto.trackId,
    reactions: dto.reactions.map(toTrackReaction),
    moment: toMoment(dto.moment),
  };
}

export function toSceneReactions(dto: Schemas["SceneReactionsOut"]): SceneReactions {
  return {
    movieId: dto.movieId,
    reactions: dto.reactions.map(toSceneReaction),
    moment: toMoment(dto.moment),
  };
}

const base = (duoId: DuoId) => `/v1/duos/${encodeURIComponent(duoId)}`;

export class HttpRoomsService implements RoomsService {
  async rooms(duoId: DuoId): Promise<Rooms> {
    const dto = await api.get<Schemas["RoomsOut"]>(`${base(duoId)}/rooms`);
    return {
      invitations: dto.invitations.map(toInvitation),
      queue: dto.queue.map(toQueueItem),
      trackReactions: dto.trackReactions.map(toTrackReaction),
      sceneReactions: dto.sceneReactions.map(toSceneReaction),
      media: toMediaStates(dto.media),
    };
  }

  async media(duoId: DuoId): Promise<MediaStates> {
    return toMediaStates(await api.get<Schemas["MediaStatesOut"]>(`${base(duoId)}/media`));
  }

  async command(duoId: DuoId, media: "music" | "movie", command: MediaCommand): Promise<MediaStates> {
    const body: Schemas["MediaCommand"] = command;
    const dto = await api.post<Schemas["MediaStatesOut"]>(
      `${base(duoId)}/media/${media}/commands`,
      body,
    );
    return toMediaStates(dto);
  }

  async invite(duoId: DuoId, room: DuoRoomId, activity: ActivityKind | null): Promise<DuoInvitation> {
    if (room === "moments") throw new Error("Moments isn't a room you invite someone to");
    const body: Schemas["InvitationCreate"] = { room, activity };
    // A second try returns the pending invitation, so resending is harmless.
    const dto = await api.post<Schemas["InvitationOut"]>(`${base(duoId)}/invitations`, body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return toInvitation(dto);
  }

  async respond(duoId: DuoId, invitationId: string, accept: boolean): Promise<DuoInvitation> {
    const body: Schemas["InvitationResponse"] = { accept };
    const dto = await api.post<Schemas["InvitationOut"]>(
      `${base(duoId)}/invitations/${encodeURIComponent(invitationId)}/response`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 1 },
    );
    return toInvitation(dto);
  }

  async seen(duoId: DuoId, invitationId: string): Promise<DuoInvitation> {
    const dto = await api.post<Schemas["InvitationOut"]>(
      `${base(duoId)}/invitations/${encodeURIComponent(invitationId)}/seen`,
      undefined,
      { idempotencyKey: crypto.randomUUID(), retries: 1 },
    );
    return toInvitation(dto);
  }

  async addToQueue(duoId: DuoId, trackId: string): Promise<QueueItem> {
    const body: Schemas["QueueAdd"] = trackId.startsWith("itunes:")
      ? { source: "itunes", id: trackId.slice("itunes:".length) }
      : { trackId };
    const dto = await api.post<Schemas["QueueItemOut"]>(`${base(duoId)}/music/queue`, body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return toQueueItem(dto);
  }

  async reactToTrack(
    duoId: DuoId,
    trackId: string,
    emoji: MusicReactionEmoji | null,
  ): Promise<TrackReactions> {
    const body: Schemas["TrackReactionSet"] = { emoji };
    const dto = await api.put<Schemas["TrackReactionsOut"]>(
      `${base(duoId)}/music/reactions/${encodeURIComponent(trackId)}`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 1 },
    );
    return toTrackReactions(dto);
  }

  async reactToScene(duoId: DuoId, movieId: string, reaction: SceneReactionKind): Promise<SceneReactions> {
    const body: Schemas["SceneReactionCreate"] = { movieId, reaction };
    const dto = await api.post<Schemas["SceneReactionsOut"]>(`${base(duoId)}/movie/scene-reactions`, body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return toSceneReactions(dto);
  }
}
