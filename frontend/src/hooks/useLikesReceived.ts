import { useCallback, useEffect, useState } from "react";
import { discoveryService, type DiscoveryCard } from "@/services";
import type { ProfileId } from "@/types";

export interface LikesReceived {
  status: "loading" | "ready" | "error";
  cards: readonly DiscoveryCard[];
  /** More people who like the student, not shown on their plan (Free sees one). */
  hidden: number;
  /** Takes someone out once answered (liked back, passed, reported, blocked). */
  remove(id: ProfileId): void;
  retry(): void;
}

/** People who like the student and are waiting for an answer, from the server. */
export function useLikesReceived(): LikesReceived {
  const [status, setStatus] = useState<LikesReceived["status"]>("loading");
  const [cards, setCards] = useState<DiscoveryCard[]>([]);
  const [hidden, setHidden] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    discoveryService.likesReceived().then(
      (received) => {
        if (cancelled) return;
        setCards(received.cards);
        setHidden(received.hidden);
        setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const remove = useCallback(
    (id: ProfileId) => setCards((current) => current.filter((card) => card.profile.id !== id)),
    [],
  );
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { status, cards, hidden, remove, retry };
}
