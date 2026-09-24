import { useSyncExternalStore } from "react";
import { movieService, musicService } from "@/services";
import type { PlayerSnapshot } from "@/services/music/MusicService";
import type { ScreeningSnapshot } from "@/services/movie/MovieService";

// Stable functions, so React subscribes once.
const subscribeMusic = (listener: () => void) => musicService.player.subscribe(listener);
const musicSnapshot = () => musicService.player.getSnapshot();
const subscribeScreening = (listener: () => void) => movieService.player.subscribe(listener);
const screeningSnapshot = () => movieService.player.getSnapshot();

/** The Music Room player's state (track, playing, volume). Position is read per frame. */
export function useMusicPlayer(): PlayerSnapshot {
  return useSyncExternalStore(subscribeMusic, musicSnapshot);
}

/** The Movie Room screening's state. Position is read per frame. */
export function useScreening(): ScreeningSnapshot {
  return useSyncExternalStore(subscribeScreening, screeningSnapshot);
}
