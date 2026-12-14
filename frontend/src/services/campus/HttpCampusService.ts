/**
 * The Campus feed and its games, on the server.
 *
 * Posts are kept on the server for a day so everyone on campus sees the same
 * feed; games are held there only while they're played (in Redis, never in the
 * database), so both players see the same rounds and neither can peek early.
 */
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type {
  CampusFeedPage,
  CampusGame,
  CampusPerson,
  CampusPost,
  CampusSong,
  CampusSongPlayback,
  CampusSongSelection,
  CampusReportReason,
  CampusService,
  GameInvite,
  MusicTrack,
  PostViewers,
} from "./CampusService";

type Schemas = components["schemas"];

export function toPerson(dto: Schemas["CampusPersonOut"]): CampusPerson {
  return {
    publicId: dto.publicId,
    name: dto.name,
    photoUrl: dto.photoUrl ?? null,
  };
}

function toPost(dto: Schemas["CampusPostOut"]): CampusPost {
  return {
    id: dto.id,
    author: toPerson(dto.author),
    photo: dto.photo,
    caption: dto.caption,
    createdAt: Date.parse(dto.createdAt),
    expiresAt: Date.parse(dto.expiresAt),
    mine: dto.mine,
    music: dto.music
      ? {
          id: dto.music.id,
          title: dto.music.title,
          artist: dto.music.artist,
          url: dto.music.url,
          durationMs: dto.music.durationMs,
          startMs: dto.music.startMs ?? 0,
        }
      : null,
    song: dto.song
      ? {
          source: dto.song.source,
          id: dto.song.id,
          title: dto.song.title,
          artist: dto.song.artist,
          artworkUrl: dto.song.artworkUrl ?? null,
          link: dto.song.link,
          startSec: dto.song.startSec,
        }
      : null,
    likedByMe: dto.likedByMe,
    likeCount: dto.likeCount ?? null,
  };
}

function toGame(dto: Schemas["GameOut"]): CampusGame {
  return {
    id: dto.id,
    partner: toPerson(dto.partner),
    questionIds: dto.questionIds,
    round: dto.round,
    results: dto.results,
    myPick: dto.myPick ?? null,
    theyPicked: dto.theyPicked,
    status: dto.status,
    leftBy: dto.leftBy ?? null,
    expiresAt: Date.parse(dto.expiresAt),
  };
}

const postPath = (postId: string) => `/v1/campus/posts/${encodeURIComponent(postId)}`;
const invitePath = (inviteId: string) =>
  `/v1/campus/games/invites/${encodeURIComponent(inviteId)}`;
const gamePath = (gameId: string) => `/v1/campus/games/${encodeURIComponent(gameId)}`;

export class HttpCampusService implements CampusService {
  async feed(cursor?: string | null, signal?: AbortSignal): Promise<CampusFeedPage> {
    const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const dto = await api.get<Schemas["CampusFeedOut"]>(`/v1/campus/feed${query}`, { signal });
    return { posts: dto.posts.map(toPost), nextCursor: dto.nextCursor ?? null };
  }

  async post(
    mediaAssetId: string,
    caption: string,
    music?: { trackId: string; startMs: number },
    song?: CampusSongSelection,
  ): Promise<CampusPost> {
    const body: Schemas["CampusPostCreate"] = {
      mediaAssetId,
      caption,
      musicTrackId: music?.trackId ?? null,
      musicStartMs: music?.startMs ?? 0,
      song: song ? { source: song.source, id: song.id, startSec: song.startSec ?? 0 } : null,
    };
    // Not retried: the server refuses a photo posted twice, so a repeat after
    // a dropped response would read as a failure.
    return toPost(await api.post<Schemas["CampusPostOut"]>("/v1/campus/posts", body));
  }

  async searchSongs(query: string, signal?: AbortSignal): Promise<CampusSong[]> {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    const suffix = params.size ? `?${params.toString()}` : "";
    const dto = await api.get<Schemas["CampusSongSearchOut"]>(
      `/v1/campus/music/search${suffix}`,
      { signal },
    );
    return dto.songs.map((song) => ({
      source: song.source,
      id: song.id,
      title: song.title,
      artist: song.artist,
      artworkUrl: song.artworkUrl ?? null,
      link: song.link,
      startSec: song.startSec,
      previewUrl: song.previewUrl ?? null,
    }));
  }

  async resolveSong(input: { source: "youtube"; id: string }): Promise<CampusSong> {
    const dto = await api.post<Schemas["CampusSongOut"]>("/v1/campus/music/resolve", input);
    return {
      source: dto.source,
      id: dto.id,
      title: dto.title,
      artist: dto.artist,
      artworkUrl: dto.artworkUrl ?? null,
      link: dto.link,
      startSec: dto.startSec,
    };
  }

  async playback(postId: string): Promise<CampusSongPlayback> {
    const dto = await api.get<Schemas["CampusSongPlaybackOut"]>(
      `${postPath(postId)}/playback`,
      { retries: 0 },
    );
    return {
      source: dto.source,
      previewUrl: dto.previewUrl ?? null,
      youtubeId: dto.youtubeId ?? null,
      startSec: dto.startSec,
      endSec: dto.endSec,
    };
  }

  async markWatched(postId: string): Promise<void> {
    // Seen twice is seen once on the server, so a retry is harmless.
    await api.put<undefined>(`${postPath(postId)}/view`, undefined, { retries: 1 });
  }

  async viewers(postId: string): Promise<PostViewers> {
    const dto = await api.get<Schemas["PostViewersOut"]>(`${postPath(postId)}/viewers`);
    return {
      total: dto.total,
      people: dto.people.map(toPerson),
      namesShown: dto.namesShown,
    };
  }

  async remove(postId: string): Promise<void> {
    await api.delete<undefined>(postPath(postId));
  }

  async setLike(postId: string, liked: boolean): Promise<void> {
    // Liking and unliking are idempotent by nature (a set, not a toggle), so a
    // dropped response is safe to repeat.
    const retry = { idempotencyKey: crypto.randomUUID(), retries: 1 };
    const path = `${postPath(postId)}/like`;
    if (liked) await api.put<Schemas["CampusLikeOut"]>(path, undefined, retry);
    else await api.delete<Schemas["CampusLikeOut"]>(path, retry);
  }

  async report(postId: string, reason: CampusReportReason): Promise<void> {
    const body: Schemas["ReportCreate"] = {
      subjectType: "post",
      subjectId: postId,
      reason,
      detail: "",
    };
    await api.post<undefined>("/v1/reports", body);
  }

  async invite(postId: string): Promise<GameInvite> {
    const body: Schemas["GameInviteCreate"] = { postId };
    const dto = await api.post<Schemas["GameInviteOut"]>("/v1/campus/games/invites", body);
    return { id: dto.id, to: toPerson(dto.to), expiresAt: Date.parse(dto.expiresAt) };
  }

  async cancelInvite(inviteId: string): Promise<void> {
    await api.delete<undefined>(invitePath(inviteId));
  }

  async accept(inviteId: string): Promise<CampusGame> {
    return toGame(await api.post<Schemas["GameOut"]>(`${invitePath(inviteId)}/accept`));
  }

  async decline(inviteId: string): Promise<void> {
    await api.post<undefined>(`${invitePath(inviteId)}/decline`);
  }

  async game(gameId: string, signal?: AbortSignal): Promise<CampusGame> {
    return toGame(await api.get<Schemas["GameOut"]>(gamePath(gameId), { signal }));
  }

  async currentGame(): Promise<string | null> {
    return (await api.get<Schemas["CurrentGameOut"]>("/v1/campus/games/current")).gameId ?? null;
  }

  async pick(gameId: string, round: number, choice: number): Promise<CampusGame> {
    const body: Schemas["GamePickIn"] = { round, choice };
    // A pick is final on the server and a repeat changes nothing, so it's safe to retry.
    return toGame(
      await api.post<Schemas["GameOut"]>(`${gamePath(gameId)}/picks`, body, {
        idempotencyKey: crypto.randomUUID(),
        retries: 1,
      }),
    );
  }

  async leave(gameId: string): Promise<void> {
    await api.post<undefined>(`${gamePath(gameId)}/leave`);
  }
  async music(signal?: AbortSignal): Promise<MusicTrack[]> {
    const dto = await api.get<Schemas["MusicCatalogueOut"]>("/v1/campus/music", { signal });
    return dto.tracks.map((track) => ({
      id: track.id,
      title: track.title,
      artist: track.artist,
      url: track.url,
      durationMs: track.durationMs,
    }));
  }
}
