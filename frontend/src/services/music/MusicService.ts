import type { PlayerSnapshot } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";

export type { PlayerSnapshot };
export type PlayableTrack = Exclude<MusicTrack, { kind: "itunes" }>;

export function isPlayable(track: MusicTrack | null | undefined): track is PlayableTrack {
  return track?.kind === "demo" || track?.kind === "stream";
}

/**
 * What the Music Room plays with on this device. The UI only knows tracks and
 * these controls; a licensed provider would implement the same interface. What
 * plays, and when (the queue, the song, play/pause/seek), is the Duo's on the
 * server; useSharedPlayback keeps this player with it.
 */
export interface MusicPlayer {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: () => void): () => void;
  /** Position in the current track, in ms. Read it per frame; it isn't in the snapshot. */
  position(): number;
  /** Cues a track, paused. */
  load(track: PlayableTrack, positionMs?: number): void;
  setPreview?(track: Extract<MusicTrack, { kind: "itunes" }>, url: string, durationMs: number, positionMs?: number): void;
  previewDuration?(): number | null;
  clearPreview?(): void;
  onAudioError?(listener: (trackId: string) => void): () => void;
  /** Gets ready to play, so the first tap doesn't wait. Call it when idle. */
  prepare(): void;
  /** Frees whatever `prepare` opened, if nothing is playing. */
  release(): void;
  /** Must be called from a tap the first time: browsers block sound until then. */
  play(): Promise<void>;
  pause(): void;
  seek(positionMs: number): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  onEnded(listener: (trackId: string) => void): () => void;
}

export interface MusicService {
  catalog(): readonly MusicTrack[];
  track(id: string): MusicTrack | undefined;
  /** The one player the Duo uses; it keeps playing while you move around the Duo. */
  readonly player: MusicPlayer;
  /** Where the sound comes from, said plainly in the UI. */
  readonly sourceLabel: string;
}
