// Lookups into the demo music and movie catalogues.
import { MOVIES } from "@/data/movies";
import { MUSIC_TRACKS } from "@/data/music";
import type { Movie, MusicTrack, QueueItem } from "@/types";

export function trackById(id: string | null | undefined): MusicTrack | undefined {
  return id ? MUSIC_TRACKS.find((track) => track.id === id) : undefined;
}

/** How every Epidemic Sound song's cover is drawn (no images are fetched from the provider). */
const STREAM_ART: MusicTrack["art"] = { from: "#3b1f4a", to: "#ff3d8b", accent: "#ffe3ef", motif: "waves" };

/** The song a queue item plays: a catalogue track, or an Epidemic Sound song from its details. */
export function trackOf(item: QueueItem | null | undefined): MusicTrack | undefined {
  if (!item) return undefined;
  if (!item.stream) return trackById(item.trackId);
  const base = MUSIC_TRACKS[0];
  if (!base) return undefined;
  return {
    id: item.trackId,
    title: item.stream.title,
    artist: item.stream.artist,
    durationMs: item.stream.durationMs,
    mood: "Epidemic Sound",
    art: STREAM_ART,
    // Never played: a stream plays from the provider, not the synthesiser.
    synth: base.synth,
    stream: true,
  };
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
