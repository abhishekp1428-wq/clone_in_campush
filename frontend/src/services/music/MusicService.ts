import type { PlayerSnapshot } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";

export type { PlayerSnapshot };

/**
 * What the Music Room plays with. The UI only knows tracks and these controls;
 * a real provider (with its own licensing and sign-in) would implement the same
 * interface. Playback is local to this device: the Duo's shared state (queue,
 * current track, reactions) lives in the Duo, and a real-time build would sync
 * play/pause through DuoSync.
 */
export interface MusicPlayer {
  getSnapshot(): PlayerSnapshot;
  subscribe(listener: () => void): () => void;
  /** Position in the current track, in ms. Read it per frame; it isn't in the snapshot. */
  position(): number;
  /** Cues a track, paused. */
  load(track: MusicTrack, positionMs?: number): void;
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
