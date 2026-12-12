import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { type DeckKind, loadDeck, loadedDeck, onDeckLoaded } from "@/data/decks";

/**
 * A game's question deck: starts fetching it when the screen mounts (a game's
 * cover is read first, so Play seldom waits), and says whether its words can be
 * looked up yet. `failed` is for a screen to say so plainly and offer `retry`.
 * `kind` is null for a screen that has no deck.
 */
export function useDeck(kind: DeckKind | null): { ready: boolean; failed: boolean; retry: () => void } {
  const ready = useSyncExternalStore(onDeckLoaded, () => kind === null || loadedDeck(kind) !== undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (kind === null) return;
    let current = true;
    loadDeck(kind).catch(() => {
      if (current) setFailed(true);
    });
    return () => {
      current = false;
    };
  }, [kind, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return { ready, failed, retry };
}
