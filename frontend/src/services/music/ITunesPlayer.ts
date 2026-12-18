import type { MusicTrack } from "@/types";
import type { MusicPlayer, PlayerSnapshot } from "./MusicService";
type ITunesTrack = Extract<MusicTrack, { kind: "itunes" }>;

/** Plain HTML audio playback for an already resolved iTunes preview URL. */
export class ITunesPlayer implements MusicPlayer {
  private audio: HTMLAudioElement | null = null;
  private track: ITunesTrack | null = null;
  private volume = 0.8;
  private muted = false;
  private offset = 0;
  private durationMs: number | null = null;
  private playBlocked = false;
  private readonly listeners = new Set<() => void>();
  private readonly ended = new Set<(id: string) => void>();
  private readonly errors = new Set<(id: string) => void>();
  private element() {
    if (!this.audio) {
      this.audio = new Audio(); this.audio.preload = "auto";
      this.audio.addEventListener("play", () => this.emit()); this.audio.addEventListener("pause", () => this.emit());
      this.audio.addEventListener("error", () => { const id = this.track?.id; this.audio!.removeAttribute("src"); this.emit(); if (id) this.errors.forEach((fn) => fn(id)); });
      this.audio.addEventListener("ended", () => { this.emit(); if (this.track) this.ended.forEach((fn) => fn(this.track!.id)); });
    }
    this.audio.volume = this.volume; this.audio.muted = this.muted; return this.audio;
  }
  private emit() { this.listeners.forEach((fn) => fn()); }
  getSnapshot = (): PlayerSnapshot => ({ trackId: this.track?.id ?? null, playing: Boolean(this.audio && !this.audio.paused), volume: this.volume, muted: this.muted, playBlocked: this.playBlocked });
  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => this.listeners.delete(fn); };
  onEnded(fn: (id: string) => void) { this.ended.add(fn); return () => this.ended.delete(fn); }
  onAudioError(fn: (id: string) => void) { this.errors.add(fn); return () => this.errors.delete(fn); }
  position() { return this.audio ? this.audio.currentTime * 1000 : this.offset; }
  load(_track: Exclude<MusicTrack, ITunesTrack>, _positionMs?: number) { /* iTunes needs a resolved URL. */ }
  setPreview(track: ITunesTrack, url: string, durationMs: number, positionMs = 0) {
    const audio = this.element(); this.track = track; this.durationMs = Math.min(durationMs, 30_000); this.offset = Math.max(0, Math.min(positionMs, this.durationMs));
    if (audio.src !== url) audio.src = url;
    audio.currentTime = this.offset / 1000; this.emit();
  }
  previewDuration() { return this.durationMs; }
  clearPreview() { this.audio?.pause(); if (this.audio) this.audio.removeAttribute("src"); this.track = null; this.emit(); }
  stop() { this.clearPreview(); this.offset = 0; }
  prepare() { this.element(); }
  release() { if (this.audio?.paused) this.clearPreview(); }
  async play() {
    if (!this.track || !this.audio?.src) return;
    try { await this.audio.play(); this.playBlocked = false; this.emit(); }
    catch (error) { if (error instanceof DOMException && error.name === "NotAllowedError") { this.playBlocked = true; this.emit(); return; } throw error; }
  }
  pause() { if (this.audio) { this.offset = this.position(); this.audio.pause(); } }
  seek(ms: number) { this.offset = Math.max(0, Math.min(ms, this.durationMs ?? Number.MAX_SAFE_INTEGER)); if (this.audio) this.audio.currentTime = this.offset / 1000; }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); if (this.audio) this.audio.volume = this.volume; }
  setMuted(v: boolean) { this.muted = v; if (this.audio) this.audio.muted = v; }
}
