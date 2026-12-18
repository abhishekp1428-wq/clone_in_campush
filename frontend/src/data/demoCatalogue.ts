// The demo catalogue for the Music and Movie Rooms: fictional tracks and films,
// made in the browser (nothing licensed or streamed). The data lives in
// demoCatalogue.json, the one package the server reads too: its copy
// (backend/app/modules/rooms/catalogue.json) must stay byte-identical, so both
// students always see the same ids. This module gives the JSON its types.
import type {
  Movie,
  MovieScene,
  MusicTrack,
  ScaleName,
  SubtitleLine,
  TrackArt,
  TrackSynth,
} from "@/types";
import catalogue from "./demoCatalogue.json";

function oneOf<T extends string>(value: string, allowed: readonly T[], what: string): T {
  const found = allowed.find((candidate) => candidate === value);
  if (found === undefined) throw new Error(`Unknown ${what}: ${value}`);
  return found;
}

const SCALES: readonly ScaleName[] = ["major", "minor", "dorian", "pentatonic", "lydian"];
const DRUMS: readonly TrackSynth["drums"][] = ["none", "soft", "lofi"];
const MOTIFS: readonly TrackArt["motif"][] = ["sun", "waves", "grid", "moon", "rings", "petals", "stripes"];
const SCENES: readonly MovieScene[] = ["road", "city", "sea", "campus", "stars", "rain"];

type RawArt = (typeof catalogue.tracks)[number]["art"];
type RawSynth = (typeof catalogue.tracks)[number]["synth"];

const art = (raw: RawArt): TrackArt => ({ ...raw, motif: oneOf(raw.motif, MOTIFS, "motif") });

const synth = (raw: RawSynth): TrackSynth => ({
  ...raw,
  scale: oneOf(raw.scale, SCALES, "scale"),
  drums: oneOf(raw.drums, DRUMS, "drums"),
});

export const MUSIC_TRACKS: readonly MusicTrack[] = catalogue.tracks.map((track) => ({
  kind: "demo",
  ...track,
  art: art(track.art),
  synth: synth(track.synth),
}));

export const MOVIES: readonly Movie[] = catalogue.movies.map((movie) => ({
  ...movie,
  poster: art(movie.poster),
  scene: oneOf(movie.scene, SCENES, "scene"),
  subtitles: movie.subtitles satisfies readonly SubtitleLine[],
  score: synth(movie.score),
}));

/** The songs a new Duo's queue starts with (the server adds them). */
export const STARTER_QUEUE: readonly string[] = catalogue.starterQueue;
