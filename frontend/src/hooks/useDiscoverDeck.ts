import { useCallback, useEffect, useRef, useState } from "react";
import { discoveryService, type DeckEmptyReason, type DiscoveryCard } from "@/services";
import { isApiError } from "@/services/api";
import type { DiscoveryPreferences, ProfileId } from "@/types";

/** Fetch the next page once this few cards are left. */
const REFILL_AT = 3;

export interface DiscoverDeck {
  status: "loading" | "ready" | "error";
  /** The deck, front card first. */
  cards: readonly DiscoveryCard[];
  /** Why there are no cards (once the server has said so). */
  emptyReason: DeckEmptyReason | null;
  /** Takes a card out (after a like, pass, report or block). */
  remove(id: ProfileId): DiscoveryCard | undefined;
  /** Puts a card first (an undone pass, or a pass that didn't reach the server). */
  putFront(card: DiscoveryCard): void;
  retry(): void;
}

/**
 * Discover's deck, from the server: who is in it and in what order is decided
 * there. The deck keeps a few cards and fetches the next page before it runs
 * out; decisions made meanwhile drop out server-side, so a page never repeats
 * anyone. New preferences start it over.
 *
 * `hidden` are people already decided on this device that the server can't
 * know about yet (likes, until Phase 10 moves them to the server).
 */
export function useDiscoverDeck(
  preferences: DiscoveryPreferences,
  hidden: ReadonlySet<ProfileId>,
): DiscoverDeck {
  const [status, setStatus] = useState<DiscoverDeck["status"]>("loading");
  const [cards, setCards] = useState<DiscoveryCard[]>([]);
  const [emptyReason, setEmptyReason] = useState<DeckEmptyReason | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Bumped after every page, so the refill check runs again even when a page
  // added nothing new.
  const [pages, setPages] = useState(0);
  const cursor = useRef<string | null>(null);
  // Cards shown since the last start from the top (a full sweep that shows nobody new ends it).
  const shownThisSweep = useRef(0);
  const fetching = useRef(false);
  const generation = useRef(0);
  const cardsRef = useRef(cards);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);
  const hiddenRef = useRef(hidden);
  useEffect(() => {
    hiddenRef.current = hidden;
  }, [hidden]);

  const fetchPage = useCallback(async (from: string | null): Promise<void> => {
    const mine = generation.current;
    fetching.current = true;
    try {
      const page = await discoveryService.feed(from);
      if (mine !== generation.current) return;
      const held = new Set(cardsRef.current.map((card) => card.profile.id));
      const fresh = page.cards.filter(
        (card) => !held.has(card.profile.id) && !hiddenRef.current.has(card.profile.id),
      );
      cursor.current = page.nextCursor;
      if (from === null) shownThisSweep.current = 0;
      shownThisSweep.current += fresh.length;
      setCards((current) => [...current, ...fresh]);
      // A whole sweep with nobody new to show: the server's reason, or everyone seen.
      if (page.nextCursor === null && shownThisSweep.current === 0) {
        setEmptyReason(page.emptyReason ?? "exhausted");
      } else {
        setEmptyReason(page.emptyReason);
      }
      setStatus("ready");
    } catch (error) {
      if (mine !== generation.current) return;
      if (isApiError(error) && error.code === "cursor_invalid" && from !== null) {
        cursor.current = null; // start again; cards already held are skipped
        fetching.current = false;
        await fetchPage(null);
        return;
      }
      // A page that fails later keeps what's already shown.
      if (cardsRef.current.length === 0) setStatus("error");
    } finally {
      if (mine === generation.current) {
        fetching.current = false;
        setPages((n) => n + 1);
      }
    }
  }, []);

  // Start (or start over, for new preferences).
  const preferencesKey = JSON.stringify(preferences);
  useEffect(() => {
    generation.current += 1;
    cursor.current = null;
    fetching.current = false;
    cardsRef.current = [];
    setCards([]);
    setEmptyReason(null);
    setStatus("loading");
    void fetchPage(null);
  }, [preferencesKey, attempt, fetchPage]);

  // Refill before running out. Once everything was shown, ask again from the
  // start: it catches anyone new and, when there's no one, says why.
  useEffect(() => {
    if (status !== "ready" || fetching.current || cards.length > REFILL_AT) return;
    if (cursor.current) void fetchPage(cursor.current);
    else if (cards.length === 0 && emptyReason === null) void fetchPage(null);
  }, [cards.length, status, emptyReason, pages, fetchPage]);

  const remove = useCallback((id: ProfileId) => {
    const removed = cardsRef.current.find((card) => card.profile.id === id);
    setCards((current) => current.filter((card) => card.profile.id !== id));
    return removed;
  }, []);

  const putFront = useCallback((card: DiscoveryCard) => {
    setEmptyReason(null);
    setCards((current) => [card, ...current.filter((c) => c.profile.id !== card.profile.id)]);
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { status, cards, emptyReason, remove, putFront, retry };
}
