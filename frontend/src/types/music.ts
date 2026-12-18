/** Scales the demo tracks are written in. */
export type ScaleName = "major" | "minor" | "dorian" | "pentatonic" | "lydian";

/**
 * How a demo track is played. The prototype has no licensed music, so each
 * track is a short piece synthesised in the browser from these parameters.
 */
export interface TrackSynth {
  bpm: number;
  /** MIDI note of the key's root, e.g. 57 = A3. */
  root: number;
  scale: ScaleName;
  /** Chord roots as scale degrees (0-based), one per bar; the pattern loops. */
  progression: readonly number[];
  /** One step per eighth note: an index into the bar's chord tones, or -1 for a rest. */
  arpeggio: readonly number[];
  drums: "none" | "soft" | "lofi";
  /** 0–1: how open the pad sounds. */
  brightness: number;
}

/** Generated cover art: two colours and a motif, drawn as SVG. */
export interface TrackArt {
  from: string;
  to: string;
  accent: string;
  motif: "sun" | "waves" | "grid" | "moon" | "rings" | "petals" | "stripes";
}

interface MusicTrackBase {
  id: string;
  title: string;
  artist: string;
  durationMs: number;
  mood?: string;
  art?: TrackArt;
}

export type MusicTrack =
  | (MusicTrackBase & { kind: "demo"; mood: string; art: TrackArt; synth: TrackSynth })
  | (MusicTrackBase & { kind: "stream"; mood: string; art: TrackArt; synth: TrackSynth; stream: true })
  | { kind: "itunes"; id: string; title: string; artist: string; durationMs: number; artworkUrl: string; link: string };
