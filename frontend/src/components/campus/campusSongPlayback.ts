const activePlayers = new Set<() => void>();

export function registerCampusSongPlayer(stop: () => void) {
  activePlayers.add(stop);
  return () => {
    activePlayers.delete(stop);
  };
}

/** Stops every provider preview in the feed before a post opens. */
export function pauseCampusSongs() {
  for (const stop of [...activePlayers]) stop();
}
