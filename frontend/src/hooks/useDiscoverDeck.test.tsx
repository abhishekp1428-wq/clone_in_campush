import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PREFERENCES } from "@/config/discovery";
import { discoveryCard, publicProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import type { DiscoveryPreferences } from "@/types";
import { useDiscoverDeck } from "./useDiscoverDeck";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number) => ({ profile: publicProfile(id(n), { name: `Student ${n}` }), signals: [] });
const page = (numbers: number[], nextCursor: string | null, emptyReason: string | null = null) =>
  jsonResponse(200, { items: numbers.map(item), nextCursor, emptyReason });

function deck(preferences: DiscoveryPreferences = DEFAULT_PREFERENCES) {
  return renderHook(({ prefs }) => useDiscoverDeck(prefs), { initialProps: { prefs: preferences } });
}

const names = (cards: readonly { profile: { id: string } }[]) => cards.map((c) => c.profile.id);

describe("useDiscoverDeck", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the first page and refills before running out", async () => {
    let calls = 0;
    const fetchMock = stubApi({
      "GET /v1/discovery/feed": () => {
        calls += 1;
        return calls === 1 ? page([1, 2, 3, 4], "c1") : page([5, 6], null);
      },
    });
    const { result } = deck();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(names(result.current.cards)).toEqual([id(1), id(2), id(3), id(4)]);
    act(() => void result.current.remove(id(1)));
    await waitFor(() => expect(result.current.cards).toHaveLength(5));
    expect(names(result.current.cards)).toEqual([id(2), id(3), id(4), id(5), id(6)]);
    const second = new URL(String(fetchMock.mock.calls[1]?.[0]), "http://localhost");
    expect(second.searchParams.get("cursor")).toBe("c1");
  });

  it("says why it's empty, and puts an undone pass back first", async () => {
    stubApi({ "GET /v1/discovery/feed": () => page([], null, "filtered") });
    const { result } = deck();
    await waitFor(() => expect(result.current.emptyReason).toBe("filtered"));
    act(() => result.current.putFront(discoveryCard(id(9))));
    expect(names(result.current.cards)).toEqual([id(9)]);
    expect(result.current.emptyReason).toBeNull();
  });

  it("skips people already decided on this device, without looping", async () => {
    let calls = 0;
    stubApi({
      "GET /v1/discovery/feed": () => {
        calls += 1;
        return page([1, 2], null);
      },
    });
    const { result } = deck();
    await waitFor(() => expect(result.current.cards).toHaveLength(2));
    act(() => {
      result.current.remove(id(1));
      result.current.remove(id(2));
    });
    await waitFor(() => expect(result.current.emptyReason).toBe("exhausted"));
    expect(result.current.cards).toEqual([]);
    expect(calls).toBe(2);
  });

  it("a page already on its way can't bring back someone decided meanwhile", async () => {
    let calls = 0;
    let answer: (response: Response) => void = () => undefined;
    stubApi({
      "GET /v1/discovery/feed": () => {
        calls += 1;
        if (calls === 1) return page([1], null);
        return new Promise<Response>((resolve) => {
          answer = resolve;
        });
      },
    });
    const { result } = deck();
    await waitFor(() => expect(names(result.current.cards)).toEqual([id(1)]));
    // The last card goes: the deck asks again, before the server has the decision.
    act(() => void result.current.remove(id(1)));
    await waitFor(() => expect(calls).toBe(2));
    await act(async () => {
      answer(page([1], null));
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.emptyReason).toBe("exhausted"));
    expect(result.current.cards).toEqual([]);
  });

  it("someone put back is in the deck again, whatever comes next", async () => {
    stubApi({ "GET /v1/discovery/feed": () => page([1, 2, 3, 4, 5], null) });
    const { result, rerender } = deck();
    await waitFor(() => expect(result.current.cards).toHaveLength(5));
    act(() => void result.current.remove(id(1)));
    act(() => result.current.putFront(discoveryCard(id(1))));
    rerender({ prefs: { ...DEFAULT_PREFERENCES, genderPref: "women" } });
    await waitFor(() => expect(result.current.cards).toHaveLength(5));
    expect(names(result.current.cards)).toContain(id(1));
  });

  it("starts over for new preferences, and after a stale cursor", async () => {
    let calls = 0;
    stubApi({
      "GET /v1/discovery/feed": () => {
        calls += 1;
        if (calls === 1) return page([1, 2, 3], "stale");
        if (calls === 2) return problemResponse(400, "cursor_invalid");
        return page([3, 4], null);
      },
    });
    const { result, rerender } = deck();
    await waitFor(() => expect(names(result.current.cards)).toEqual([id(1), id(2), id(3), id(4)]));
    rerender({ prefs: { ...DEFAULT_PREFERENCES, genderPref: "women" } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(calls).toBeGreaterThanOrEqual(4);
  });

  it("shows an error it can retry from", async () => {
    let fail = true;
    stubApi({
      "GET /v1/discovery/feed": () => (fail ? problemResponse(503, "service_unavailable") : page([1], null)),
    });
    const { result } = deck();
    await waitFor(() => expect(result.current.status).toBe("error"), { timeout: 5000 });
    fail = false;
    act(() => result.current.retry());
    await waitFor(() => expect(names(result.current.cards)).toEqual([id(1)]));
  });
});
