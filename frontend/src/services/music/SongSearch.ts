import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";

type Schemas = components["schemas"];

/** A song found with Epidemic Sound search (a local prototype only: never on the live site). */
export interface FoundSong {
  /** The id the Music Room queues it under. */
  trackId: string;
  title: string;
  artist: string;
  durationMs: number;
}

/** Whether song search works here; asked once, without calling the provider. */
let available: Promise<boolean> | null = null;

export function songSearchAvailable(): Promise<boolean> {
  available ??= api
    .get<Schemas["ListenStatus"]>("/v1/listen/status")
    .then((status) => status.available)
    .catch(() => {
      available = null;
      return false;
    });
  return available;
}

export async function searchSongs(query: string, signal?: AbortSignal): Promise<FoundSong[]> {
  const params = new URLSearchParams({ q: query, limit: "12" });
  const found = await api.get<Schemas["ListenSearchResponse"]>(`/v1/listen/tracks/search?${params}`, { signal });
  return found.tracks.map((track) => ({
    trackId: `es:${track.id}`,
    title: track.title,
    artist: track.artist,
    durationMs: track.durationMs,
  }));
}

/** Where a queued Epidemic Sound song plays from right now (the link expires). */
export async function streamUrl(trackId: string): Promise<string> {
  const id = trackId.replace(/^es:/, "");
  const stream = await api.get<Schemas["TrackStreamOut"]>(`/v1/listen/tracks/${encodeURIComponent(id)}/stream`);
  return stream.url;
}
