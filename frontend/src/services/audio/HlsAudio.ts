import type Hls from "hls.js";

/**
 * An audio element that plays an HLS (.m3u8) stream through hls.js where the browser
 * needs it (Chromium, Firefox) and natively where it doesn't (Safari), or a plain MP3.
 * From Abhishek's Music page; the Music Room's stream player uses it.
 *
 * hls.js is about 180 kB and only a stream needs it, so it arrives with the first
 * stream rather than with the app.
 */
export class HlsAudioController {
  readonly audio: HTMLAudioElement;
  private hls: Hls | null = null;
  private currentUrl = "";
  /** Bumped by every new track and by `destroy`: a stream that arrives under an older one is dropped. */
  private generation = 0;
  /** The stream being attached, so `play` can wait for it. */
  private attaching: Promise<void> = Promise.resolve();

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
    const generation = ++this.generation;

    if (url.includes(".m3u8")) {
      this.attaching = this.attachStream(url, startSeconds, generation);
      return;
    }
    this.attaching = Promise.resolve();
    this.playDirectly(url, startSeconds);
  }

  async play(): Promise<void> {
    await this.attaching;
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

  private async attachStream(url: string, startSeconds: number, generation: number): Promise<void> {
    // Offline, or a chunk a deploy removed: the element is left to try the address itself.
    const library = await import("hls.js").then(
      (module) => module.default,
      () => null,
    );
    if (generation !== this.generation) return;
    if (!library?.isSupported()) {
      this.playDirectly(url, startSeconds);
      return;
    }
    const hls = new library({
      enableWorker: false,
      startPosition: startSeconds,
    });
    hls.loadSource(url);
    hls.attachMedia(this.audio);
    hls.on(library.Events.MANIFEST_PARSED, () => {
      if (startSeconds > 0 && Number.isFinite(startSeconds)) {
        this.audio.currentTime = startSeconds;
      }
    });
    this.hls = hls;
  }

  private playDirectly(url: string, startSeconds: number): void {
    this.audio.src = url;
    if (startSeconds > 0 && Number.isFinite(startSeconds)) {
      const applyStart = () => {
        this.audio.currentTime = startSeconds;
        this.audio.removeEventListener("loadedmetadata", applyStart);
      };
      this.audio.addEventListener("loadedmetadata", applyStart);
    }
  }

  private detachHls(): void {
    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }
  }

  destroy(): void {
    this.generation += 1;
    this.audio.pause();
    this.detachHls();
    this.audio.removeAttribute("src");
    this.currentUrl = "";
  }
}
