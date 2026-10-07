// Shared playback, read on this device: where the Duo's music or film is now.
import type { SharedPlayback } from "@/types";

/** Where shared playback is now (never past `lengthMs`). */
export function positionNow(playback: SharedPlayback, lengthMs: number, now = Date.now()): number {
  const moved = playback.playing ? now - playback.at : 0;
  return Math.max(0, Math.min(lengthMs, playback.positionMs + moved));
}
