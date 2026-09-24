import type { Movie } from "@/types";

export interface ScreeningSnapshot {
  movieId: string | null;
  playing: boolean;
  volume: number;
  muted: boolean;
}

/**
 * What the Movie Room watches with. The prototype's "screenings" are animated
 * demo scenes with a synthesised score; a real provider would implement the
 * same controls. Shared state (the chosen film, position, subtitles) lives in
 * the Duo, and a real-time build would sync play/pause/seek through DuoSync.
 */
export interface ScreeningPlayer {
  getSnapshot(): ScreeningSnapshot;
  subscribe(listener: () => void): () => void;
  /** Position in the screening, in ms. Read it per frame; it isn't in the snapshot. */
  position(): number;
  load(movie: Movie, positionMs?: number): void;
  /** Gets ready to play, so the first tap doesn't wait. Call it when idle. */
  prepare(): void;
  /** Frees whatever `prepare` opened, if nothing is playing. */
  release(): void;
  /** Must be called from a tap: the score only plays after one. */
  play(): Promise<void>;
  pause(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  onEnded(listener: (movieId: string) => void): () => void;
}

export interface MovieService {
  catalog(): readonly Movie[];
  movie(id: string): Movie | undefined;
  readonly player: ScreeningPlayer;
  /** Where the picture comes from, said plainly in the UI. */
  readonly sourceLabel: string;
}
