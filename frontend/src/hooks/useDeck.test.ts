import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The hook, and the decks it reads, as the app first starts them: nothing fetched yet. */
async function fresh() {
  vi.resetModules();
  const { useDeck } = await import("./useDeck");
  const decks = await import("@/data/decks");
  return { useDeck, decks };
}

beforeEach(() => vi.doUnmock("@/data/decks/whoMoreLikely.json"));

describe("useDeck", () => {
  it("is ready at once for a screen with no deck", async () => {
    const { useDeck } = await fresh();
    const { result } = renderHook(() => useDeck(null));
    expect(result.current).toMatchObject({ ready: true, failed: false });
  });

  it("starts the fetch with the screen, and is ready when the deck arrives", async () => {
    const { useDeck, decks } = await fresh();
    const { result } = renderHook(() => useDeck("never_have_i_ever"));
    expect(result.current).toMatchObject({ ready: false, failed: false });
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(decks.wordsReady("never_have_i_ever")).toBe(true);
  });

  it("is ready straight away when the deck is in already", async () => {
    const { useDeck, decks } = await fresh();
    await decks.loadDeck("would_you_rather");
    const { result } = renderHook(() => useDeck("would_you_rather"));
    expect(result.current.ready).toBe(true);
  });

  it("says the deck failed to arrive, and fetches it again on retry", async () => {
    let tries = 0;
    vi.doMock("@/data/decks/whoMoreLikely.json", async () => {
      tries += 1;
      if (tries === 1) throw new Error("offline");
      return { default: [] };
    });
    const { useDeck } = await fresh();
    const { result } = renderHook(() => useDeck("who_more_likely"));
    await waitFor(() => expect(result.current.failed).toBe(true));
    expect(result.current.ready).toBe(false);

    act(() => result.current.retry());
    expect(result.current.failed).toBe(false);
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(tries).toBe(2);
  });
});
