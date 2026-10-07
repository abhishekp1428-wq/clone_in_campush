// Lookups into the demo music and movie catalogues.
import { MOVIES } from "@/data/movies";
import { MUSIC_TRACKS } from "@/data/music";
import type { Movie, MusicTrack } from "@/types";

export function trackById(id: string | null | undefined): MusicTrack | undefined {
  return id ? MUSIC_TRACKS.find((track) => track.id === id) : undefined;
}

export function movieById(id: string | null | undefined): Movie | undefined {
  return id ? MOVIES.find((movie) => movie.id === id) : undefined;
}

/** "2:48" from milliseconds. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
