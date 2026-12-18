import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";

type Schemas = components["schemas"];

import type { DuoId } from "@/types";

/** A track returned by the Duo music engine. */
export interface FoundSong {
  id: string;
  source: "itunes";
  title: string;
  artist: string;
  durationMs: number;
  artworkUrl: string;
}

export async function browseSongs(duoId: DuoId, signal?: AbortSignal) {
  const result = await api.get<Schemas["MusicBrowseOut"]>(`${base(duoId)}/music/browse`, { signal });
  return result.sections;
}

const base = (duoId: DuoId) => `/v1/duos/${encodeURIComponent(duoId)}`;

export async function searchSongs(duoId: DuoId, query: string, signal?: AbortSignal): Promise<FoundSong[]> {
  const params = new URLSearchParams({ q: query });
  const result = await api.get<Schemas["MusicSearchOut"]>(`${base(duoId)}/music/search?${params}`, { signal });
  return result.results;
}

export async function getPlayback(duoId: DuoId): Promise<Schemas["MusicPlaybackOut"]> {
  return api.get<Schemas["MusicPlaybackOut"]>(`${base(duoId)}/music/playback`);
}

/** Existing Epidemic stream resolver, retained while MixedPlayer uses it. */
export async function streamUrl(trackId: string): Promise<string> {
  const id = trackId.replace(/^es:/, "");
  const stream = await api.get<Schemas["TrackStreamOut"]>(`/v1/listen/tracks/${encodeURIComponent(id)}/stream`);
  return stream.url;
}
