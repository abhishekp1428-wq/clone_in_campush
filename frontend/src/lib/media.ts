// Lookups into the demo music and movie catalogues.
import { MOVIE_PICK_OPTIONS, MOVIES } from "@/data/movies";
import { MUSIC_TRACKS } from "@/data/music";
import type { Movie, MusicTrack } from "@/types";
import { stableHash } from "./hash";

export function trackById(id: string | null | undefined): MusicTrack | undefined {
  return id ? MUSIC_TRACKS.find((track) => track.id === id) : undefined;
}

export function movieById(id: string | null | undefined): Movie | undefined {
  return id ? MOVIES.find((movie) => movie.id === id) : undefined;
}

/** How strongly someone's profile answers pull towards an item's `leans`. */
export function leanScore(leans: readonly string[], traits: ReadonlySet<string>): number {
  return leans.filter((trait) => traits.has(trait)).length;
}

/**
 * The titles a round of "What should we watch?" offers: a stable rotation per
 * Duo and round, so the same Duo always sees the same line-up.
 */
export function moviePickOptions(duoId: string, round: number, exclude: readonly string[]): string[] {
  const pool = MOVIES.filter((movie) => !exclude.includes(movie.id));
  const source = pool.length >= MOVIE_PICK_OPTIONS ? pool : MOVIES;
  const start = stableHash(`mp:${duoId}:${round}`) % source.length;
  const rotated = [...source.slice(start), ...source.slice(0, start)];
  return rotated.slice(0, MOVIE_PICK_OPTIONS).map((movie) => movie.id);
}

/** "2:48" from milliseconds. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
