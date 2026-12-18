import { HlsAudioController } from "@/services/audio/HlsAudio";
import type { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import type { MusicPlayer, PlayerSnapshot } from "./MusicService";
import { streamUrl } from "./SongSearch";
import { ITunesPlayer } from "./ITunesPlayer";

/**
 * Plays an Epidemic Sound song from its preview stream, with the same contract as
 * the synthesiser: cued paused, started only from a tap, and its state published
 * the same way. The stream's link is fetched as the song is cued, so the tap that
 * plays it doesn't wait.
 */
class StreamPlayer {
  private audio: HTMLAudioElement | null = null;
  private controller: HlsAudioController | null = null;
  private track: MusicTrack | null = null;
  private url: string | null = null;
  private offsetMs = 0;
  private wanted = false;
  private volume = 0.8;
  private muted = false;
  private cueing = 0;
  private snapshot: PlayerSnapshot = { trackId: null, playing: false, volume: 0.8, muted: false };
  private readonly listeners = new Set<() => void>();
  private readonly endedListeners = new Set<(trackId: string) => void>();

  getSnapshot = (): PlayerSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  onEnded(listener: (trackId: string) => void): () => void {
    this.endedListeners.add(listener);
    return () => this.endedListeners.delete(listener);
  }

  private publish(): void {
    this.snapshot = {
      trackId: this.track?.id ?? null,
      playing: this.audio !== null && !this.audio.paused,
      volume: this.volume,
      muted: this.muted,
    };
    for (const listener of this.listeners) listener();
  }

  private element(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const audio = new Audio();
    audio.preload = "auto";
    audio.volume = this.volume;
    audio.muted = this.muted;
    audio.addEventListener("play", () => this.publish());
    audio.addEventListener("pause", () => this.publish());
    audio.addEventListener("ended", () => {
      const id = this.track?.id;
      this.publish();
      if (id) for (const listener of this.endedListeners) listener(id);
    });
    this.audio = audio;
    this.controller = new HlsAudioController(audio);
    return audio;
  }

  position(): number {
    return this.audio && this.url ? this.audio.currentTime * 1000 : this.offsetMs;
  }

  load(track: MusicTrack, positionMs = 0): void {
    if (this.track?.id === track.id && Math.abs(this.position() - positionMs) < 1000) return;
    const changed = this.track?.id !== track.id;
    this.track = track;
    this.offsetMs = Math.max(0, positionMs);
    this.audio?.pause();
    if (!changed && this.url) {
      this.controller?.seekMs(this.offsetMs);
      this.publish();
      return;
    }
    this.url = null;
    const cue = ++this.cueing;
    void streamUrl(track.id).then(
      (url) => {
        if (cue !== this.cueing) return;
        this.element();
        this.url = url;
        this.controller?.load(url, this.offsetMs);
        if (this.wanted) void this.controller?.play().catch(() => undefined);
      },
      () => undefined,
    );
    this.publish();
  }

  prepare(): void {
    this.element();
  }

  release(): void {
    // An audio element holds nothing while paused.
  }

  async play(): Promise<void> {
    if (!this.track) return;
    this.wanted = true;
    this.element();
    if (this.url) await this.controller?.play();
  }

  pause(): void {
    this.wanted = false;
    this.offsetMs = this.position();
    this.audio?.pause();
    this.publish();
  }

  seek(positionMs: number): void {
    this.offsetMs = Math.max(0, positionMs);
    if (this.url) this.controller?.seekMs(this.offsetMs);
    this.publish();
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.audio) this.audio.volume = this.volume;
    this.publish();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.audio) this.audio.muted = muted;
    this.publish();
  }
}

/**
 * The Music Room's one player: catalogue songs through the synthesiser, Epidemic
 * Sound songs (``track.stream``) from their streams. Only the one cued is heard.
 */
export class MixedPlayer implements MusicPlayer {
  private readonly synth: SynthPlayer;
  private readonly stream = new StreamPlayer();
  private readonly itunes = new ITunesPlayer();
  private streaming = false;
  private itunesActive = false;

  constructor(synth: SynthPlayer) {
    this.synth = synth;
  }

  private get active(): MusicPlayer {
    return this.itunesActive ? this.itunes : this.streaming ? this.stream : this.synth as unknown as MusicPlayer;
  }

  getSnapshot = (): PlayerSnapshot => this.active.getSnapshot();

  subscribe = (listener: () => void): (() => void) => {
    const offSynth = this.synth.subscribe(listener);
    const offStream = this.stream.subscribe(listener);
    const offITunes = this.itunes.subscribe(listener);
    return () => {
      offSynth();
      offStream();
      offITunes();
    };
  };

  onEnded(listener: (trackId: string) => void): () => void {
    const offSynth = this.synth.onEnded(listener);
    const offStream = this.stream.onEnded(listener);
    const offITunes = this.itunes.onEnded(listener);
    return () => {
      offSynth();
      offStream();
      offITunes();
    };
  }

  position(): number {
    return this.active.position();
  }

  load(track: MusicTrack, positionMs?: number): void {
    if (track.kind === "itunes") {
      this.active.pause();
      this.streaming = false;
      this.itunesActive = true;
      return;
    }
    this.itunesActive = false;
    const streaming = track.kind === "stream";
    if (streaming !== this.streaming) this.active.pause();
    this.streaming = streaming;
    this.active.load(track, positionMs);
  }

  setPreview(track: Extract<MusicTrack, { kind: "itunes" }>, url: string, durationMs: number, positionMs?: number): void {
    this.itunesActive = true;
    this.itunes.setPreview(track, url, durationMs, positionMs);
  }

  previewDuration(): number | null { return this.itunes.previewDuration(); }

  clearPreview(): void { this.itunes.clearPreview(); }
  onAudioError(listener: (trackId: string) => void): () => void { return this.itunes.onAudioError(listener); }

  prepare(): void {
    this.synth.prepare();
    this.stream.prepare();
    this.itunes.prepare();
  }

  release(): void {
    this.synth.release();
    this.itunes.release();
  }

  play(): Promise<void> {
    return this.active.play();
  }

  pause(): void {
    this.active.pause();
  }

  seek(positionMs: number): void {
    this.active.seek(positionMs);
  }

  setVolume(volume: number): void {
    this.synth.setVolume(volume);
    this.stream.setVolume(volume);
    this.itunes.setVolume(volume);
  }

  setMuted(muted: boolean): void {
    this.synth.setMuted(muted);
    this.stream.setMuted(muted);
    this.itunes.setMuted(muted);
  }
}
