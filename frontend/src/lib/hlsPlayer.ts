import Hls from "hls.js";
import type { ListenPlayback } from "@/services/listen/ListenService";

/** Compute expected playback position on local wall clock using server clock offset. */
export function roomPositionNowMs(
  playback: Pick<ListenPlayback, "playing" | "positionMs" | "effectiveAt">,
  durationMs: number,
  clockOffsetMs: number,
  nowMs: number = Date.now(),
): number {
  const effectiveMs = Date.parse(playback.effectiveAt);
  const serverNowMs = nowMs + clockOffsetMs;
  const elapsed =
    playback.playing && !Number.isNaN(effectiveMs) ? Math.max(0, serverNowMs - effectiveMs) : 0;
  const raw = playback.positionMs + elapsed;
  if (durationMs > 0) return Math.max(0, Math.min(durationMs, raw));
  return Math.max(0, raw);
}

/**
 * Clean audio element wrapper supporting HLS (.m3u8) across Chromium/Firefox via hls.js
 * and native Safari WebKit, as well as standard MP3 streams.
 */
export class HlsAudioController {
  readonly audio: HTMLAudioElement;
  private hls: Hls | null = null;
  private currentUrl = "";

  constructor(audio: HTMLAudioElement) {
    this.audio = audio;
  }

  load(url: string, startPositionMs: number): void {
    const startSeconds = Math.max(0, startPositionMs / 1000);
    if (this.currentUrl === url) {
      this.seekMs(startPositionMs);
      return;
    }
    this.detachHls();
    this.currentUrl = url;

    const isHls = url.includes(".m3u8");
    if (isHls && Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: false,
        startPosition: startSeconds,
      });
      hls.loadSource(url);
      hls.attachMedia(this.audio);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (startSeconds > 0 && Number.isFinite(startSeconds)) {
          this.audio.currentTime = startSeconds;
        }
      });
      this.hls = hls;
      return;
    }

    this.audio.src = url;
    if (startSeconds > 0 && Number.isFinite(startSeconds)) {
      const applyStart = () => {
        this.audio.currentTime = startSeconds;
        this.audio.removeEventListener("loadedmetadata", applyStart);
      };
      this.audio.addEventListener("loadedmetadata", applyStart);
    }
  }

  async play(): Promise<void> {
    await this.audio.play();
  }

  pause(): void {
    this.audio.pause();
  }

  seekMs(positionMs: number): void {
    const targetSec = Math.max(0, positionMs / 1000);
    if (Number.isFinite(targetSec)) {
      try {
        this.audio.currentTime = targetSec;
      } catch {
        // Ignore seek before metadata is loaded; manifest listener sets initial startPosition.
      }
    }
  }

  private detachHls(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  destroy(): void {
    this.audio.pause();
    this.detachHls();
    this.audio.removeAttribute("src");
    this.currentUrl = "";
  }
}
