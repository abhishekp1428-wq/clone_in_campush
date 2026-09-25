import { useEffect, useState } from "react";
import { discoveryService, type DiscoveryCard } from "@/services";
import type { ProfileId } from "@/types";

export interface ViewedCard {
  /** Null while loading, or when they can't be seen (gone, blocked). */
  card: DiscoveryCard | null;
  /** Like / Pass are offered (not yet decided on). */
  actionable: boolean;
  loading: boolean;
}

/**
 * The card behind `?view=<id>`: taken from `known` cards when it's there (the
 * deck, people who like you), otherwise asked from the server — a reload or a
 * shared link still opens the right person, if the student may see them.
 */
export function useViewedCard(
  viewId: ProfileId | null,
  known: readonly DiscoveryCard[],
): ViewedCard {
  const local = viewId ? known.find((card) => card.profile.id === viewId) : undefined;
  const [fetched, setFetched] = useState<{
    id: ProfileId;
    card: DiscoveryCard | null;
    actionable: boolean;
  } | null>(null);

  useEffect(() => {
    if (!viewId || local) return;
    let cancelled = false;
    discoveryService.profile(viewId).then(
      (view) => {
        if (!cancelled) setFetched({ id: viewId, card: view.card, actionable: view.actionable });
      },
      () => {
        if (!cancelled) setFetched({ id: viewId, card: null, actionable: false });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [viewId, local]);

  if (!viewId) return { card: null, actionable: false, loading: false };
  if (local) return { card: local, actionable: true, loading: false };
  if (fetched?.id === viewId) {
    return { card: fetched.card, actionable: fetched.actionable, loading: false };
  }
  return { card: null, actionable: false, loading: true };
}
