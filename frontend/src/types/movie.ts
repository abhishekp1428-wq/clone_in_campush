import type { TrackArt, TrackSynth } from "./music";

/** The animated scene a demo screening draws. */
export type MovieScene = "road" | "city" | "sea" | "campus" | "stars" | "rain";

export interface SubtitleLine {
  atMs: number;
  text: string;
}

/**
 * A fictional movie. The prototype streams nothing: a "screening" is a short
 * animated scene with subtitles and a synthesised score, so the Movie Room can
 * show a shared watch without any licensed media.
 */
export interface Movie {
  id: string;
  title: string;
  year: number;
  genre: string;
  /** The film's runtime as it would be listed, e.g. "1h 52m". */
  runtime: string;
  description: string;
  /** Profile answers that make someone pick this one (the mock partner uses them). */
  leans: readonly string[];
  poster: TrackArt;
  scene: MovieScene;
  /** Length of the demo screening. */
  screeningMs: number;
  subtitles: readonly SubtitleLine[];
  /** The moment worth talking about afterwards ("That scene…"). */
  moment: { atMs: number; label: string; starter: string };
  score: TrackSynth;
}
