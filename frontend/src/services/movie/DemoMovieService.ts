import { MOVIES } from "@/data/movies";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { Movie } from "@/types";
import type { MovieService, ScreeningPlayer, ScreeningSnapshot } from "./MovieService";

/**
 * A screening is a clock plus a quiet score. The picture is drawn by the Movie
 * Room from the movie's scene, reading `position()` each frame.
 */
class DemoScreeningPlayer implements ScreeningPlayer {
  private readonly score = new SynthPlayer(0.55);
  private movie: Movie | null = null;
  private offsetMs = 0;
  /** performance.now() when playback (re)started, or null while paused. */
  private startedAt: number | null = null;
  private timer: number | null = null;
  private snapshot: ScreeningSnapshot = { movieId: null, playing: false, volume: 0.8, muted: false };
  private readonly listeners = new Set<() => void>();
  private readonly endedListeners = new Set<(movieId: string) => void>();

  getSnapshot = (): ScreeningSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  onEnded(listener: (movieId: string) => void): () => void {
    this.endedListeners.add(listener);
    return () => this.endedListeners.delete(listener);
  }

  private publish(): void {
    const audio = this.score.getSnapshot();
    this.snapshot = {
      movieId: this.movie?.id ?? null,
      playing: this.startedAt !== null,
      volume: audio.volume,
      muted: audio.muted,
    };
    for (const listener of this.listeners) listener();
  }

  position(): number {
    if (!this.movie) return 0;
    if (this.startedAt === null) return this.offsetMs;
    return Math.min(this.movie.screeningMs, this.offsetMs + (performance.now() - this.startedAt));
  }

  load(movie: Movie, positionMs = 0): void {
    if (this.movie?.id === movie.id && this.startedAt === null && this.offsetMs === positionMs) return;
    this.pause();
    this.movie = movie;
    this.offsetMs = Math.max(0, Math.min(positionMs, movie.screeningMs - 1000));
    this.score.load(
      { id: `score:${movie.id}`, durationMs: movie.screeningMs, synth: movie.score },
      this.offsetMs,
    );
    this.publish();
  }

  prepare(): void {
    this.score.prepare();
  }

  release(): void {
    this.score.release();
  }

  async play(): Promise<void> {
    if (!this.movie || this.startedAt !== null) return;
    if (this.offsetMs >= this.movie.screeningMs - 500) this.offsetMs = 0;
    this.startedAt = performance.now();
    this.score.seek(this.offsetMs);
    this.publish();
    this.watchForEnd();
    await this.score.play();
  }

  pause(): void {
    if (this.startedAt === null) return;
    this.offsetMs = this.position();
    this.startedAt = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.score.pause();
    this.publish();
  }

  seek(positionMs: number): void {
    if (!this.movie) return;
    const target = Math.max(0, Math.min(positionMs, this.movie.screeningMs - 500));
    this.offsetMs = target;
    if (this.startedAt !== null) this.startedAt = performance.now();
    this.score.seek(target);
    this.publish();
  }

  setVolume(volume: number): void {
    this.score.setVolume(volume);
    this.publish();
  }

  setMuted(muted: boolean): void {
    this.score.setMuted(muted);
    this.publish();
  }

  private watchForEnd(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      const movie = this.movie;
      if (!movie || this.position() < movie.screeningMs) return;
      this.pause();
      this.offsetMs = movie.screeningMs;
      this.publish();
      for (const listener of this.endedListeners) listener(movie.id);
    }, 250);
  }
}

/** Demo catalogue of fictional films with locally drawn screenings. */
export class DemoMovieService implements MovieService {
  readonly player: ScreeningPlayer = new DemoScreeningPlayer();
  readonly sourceLabel = "Demo screening · drawn in your browser";

  catalog(): readonly Movie[] {
    return MOVIES;
  }

  movie(id: string): Movie | undefined {
    return MOVIES.find((movie) => movie.id === id);
  }
}
