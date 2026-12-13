import { afterEach, describe, expect, it, vi } from "vitest";
import { photo, publicProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpDiscoveryService } from "./HttpDiscoveryService";
import { profileCache } from "./profileCache";

const ID = "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d";

describe("HttpDiscoveryService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("maps the feed, keeping the server's order and wording each reason", async () => {
    stubApi({
      "GET /v1/discovery/feed": () =>
        jsonResponse(200, {
          items: [
            {
              profile: publicProfile(),
              signals: [
                { kind: "interests", values: ["Music", "Books"] },
                { kind: "intention", values: ["slow_burn"] },
                { kind: "someday_new_kind", values: ["x"] },
              ],
            },
          ],
          nextCursor: "opaque",
          emptyReason: null,
        }),
    });
    const page = await new HttpDiscoveryService().feed(null);
    expect(page.nextCursor).toBe("opaque");
    const [card] = page.cards;
    expect(card?.profile).toMatchObject({
      id: ID,
      college: "MITS Gwalior",
      photos: [photo("a").url, photo("b").url],
      // The small copies, in the same order, for wherever a photo is drawn small.
      thumbnails: [photo("a").thumbnailUrl, photo("b").thumbnailUrl],
      prompts: [{ q: "My ideal Sunday is…", a: "Chai." }],
      intention: "slow_burn",
    });
    expect(card?.signals.map((s) => [s.kind, s.short])).toEqual([
      ["interests", "2 shared interests"],
      ["intention", "Looking for the same thing"],
    ]); // an unknown kind is left out, never guessed at
    expect(profileCache.get(ID)?.name).toBe("Kabir");
  });

  it("keeps an intent in their own words as theirs", async () => {
    stubApi({
      [`GET /v1/discovery/profiles/${ID}`]: () =>
        jsonResponse(200, {
          card: {
            profile: publicProfile(ID, { intention: "custom", customIntention: "Someone kind" }),
            signals: [],
          },
          actionable: false,
        }),
    });
    const view = await new HttpDiscoveryService().profile(ID);
    expect(view.actionable).toBe(false);
    expect(view.card.profile).toMatchObject({ intention: "custom", customIntention: "Someone kind" });
  });

  it("asks for counts with every filter value", async () => {
    const fetchMock = stubApi({ "GET /v1/discovery/count": () => jsonResponse(200, { count: 4 }) });
    const count = await new HttpDiscoveryService().count({
      genderPref: "women",
      filters: {
        years: ["2nd year"],
        programs: [],
        intentions: ["slow_burn"],
        interests: ["Music", "Food & cafés"],
        vibes: [],
        rhythms: [],
      },
    });
    expect(count).toBe(4);
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
    expect(url.searchParams.get("genderPref")).toBe("women");
    expect(url.searchParams.getAll("interests")).toEqual(["Music", "Food & cafés"]);
    expect(url.searchParams.getAll("intentions")).toEqual(["slow_burn"]);
  });

  it("undo: the card back, or null when there's nothing to undo", async () => {
    stubApi({
      "DELETE /v1/discovery/passes/last": () =>
        jsonResponse(200, { profile: publicProfile(), signals: [] }),
    });
    expect((await new HttpDiscoveryService().undoPass())?.profile.id).toBe(ID);
    stubApi({ "DELETE /v1/discovery/passes/last": () => problemResponse(409, "nothing_to_undo") });
    expect(await new HttpDiscoveryService().undoPass()).toBeNull();
  });

  it("passes, blocks and reports by public id", async () => {
    const fetchMock = stubApi({
      "POST /v1/discovery/passes": () => new Response(null, { status: 204 }),
      "POST /v1/blocks": () => new Response(null, { status: 204 }),
      [`DELETE /v1/blocks/${ID}`]: () => new Response(null, { status: 204 }),
      "POST /v1/reports": () => new Response(null, { status: 204 }),
    });
    const service = new HttpDiscoveryService();
    await service.pass(ID);
    await service.block(ID);
    await service.unblock(ID);
    await service.report(ID, "harassment", "  kept asking  ");
    const bodies = fetchMock.mock.calls.map((call) => sentBody(call[1]));
    expect(bodies[0]).toEqual({ profileId: ID });
    expect(bodies[1]).toEqual({ profileId: ID });
    expect(bodies[3]).toEqual({
      subjectType: "profile",
      subjectId: ID,
      reason: "harassment",
      detail: "kept asking",
    });
  });

  it("reads and saves preferences", async () => {
    const saved = {
      genderPref: "men",
      filters: { years: [], programs: ["Civil"], intentions: [], interests: [], vibes: [], rhythms: [] },
    };
    const fetchMock = stubApi({
      "GET /v1/me/discovery-preferences": () => jsonResponse(200, saved),
      "PUT /v1/me/discovery-preferences": () => jsonResponse(200, saved),
    });
    const service = new HttpDiscoveryService();
    expect((await service.getPreferences()).filters.programs).toEqual(["Civil"]);
    await service.savePreferences(await service.getPreferences());
    expect(sentBody(fetchMock.mock.calls[2]?.[1])).toEqual(saved);
  });

  describe("Set me up", () => {
    const NEXT = "2026-12-01T18:30:00Z";
    const pick = (overrides: Record<string, unknown> = {}) => ({
      card: { profile: publicProfile(), signals: [{ kind: "interests", values: ["Music", "Books"] }] },
      counts: [40, 12, null],
      cost: "swap",
      liked: false,
      ...overrides,
    });

    it("maps a ready pick: the deck's card, counts with a few as null, cost, liked, nextAt", async () => {
      const fetchMock = stubApi({
        "GET /v1/discovery/pick": () =>
          jsonResponse(200, { status: "ready", pick: pick({ cost: "free", liked: true }), nextAt: NEXT, missing: [] }),
      });
      const state = await new HttpDiscoveryService().pickState();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(state.status).toBe("ready");
      expect(state.nextAt).toBe(Date.parse(NEXT));
      expect(state.missing).toEqual([]);
      expect(state.pick).toMatchObject({ counts: [40, 12, null], cost: "free", liked: true });
      expect(state.pick?.card.profile.name).toBe("Kabir");
      expect(state.pick?.card.signals.map((s) => s.kind)).toEqual(["interests"]);
      expect(profileCache.get(ID)?.name).toBe("Kabir");
    });

    it("maps used, incomplete (with what is missing) and none", async () => {
      const bodies = [
        { status: "used", pick: pick(), nextAt: NEXT },
        { status: "incomplete", pick: null, nextAt: NEXT, missing: ["photos", "bio", "prompts"] },
        { status: "none", nextAt: NEXT },
      ];
      stubApi({ "GET /v1/discovery/pick": () => jsonResponse(200, bodies.shift()) });
      const service = new HttpDiscoveryService();
      const used = await service.pickState();
      expect([used.status, used.pick?.liked, used.missing]).toEqual(["used", false, []]);
      const incomplete = await service.pickState();
      expect([incomplete.status, incomplete.pick, incomplete.missing]).toEqual([
        "incomplete",
        null,
        ["photos", "bio", "prompts"],
      ]);
      const none = await service.pickState();
      expect([none.status, none.pick]).toEqual(["none", null]);
    });

    it("takes ready without a pick (one is yet to be made) and used without one (the student turned them away)", async () => {
      const bodies = [
        { status: "ready", pick: null, nextAt: NEXT, missing: [] },
        { status: "used", pick: null, nextAt: NEXT, missing: [] },
      ];
      stubApi({ "GET /v1/discovery/pick": () => jsonResponse(200, bodies.shift()) });
      const service = new HttpDiscoveryService();
      const ready = await service.pickState();
      expect([ready.status, ready.pick]).toEqual(["ready", null]);
      const used = await service.pickState();
      expect([used.status, used.pick]).toEqual(["used", null]);
    });

    it("makes a pick with an idempotency key, reused by a retry", async () => {
      const fetchMock = stubApi({
        "POST /v1/discovery/pick": () =>
          jsonResponse(200, { status: "ready", pick: pick(), nextAt: NEXT, missing: [] }),
      });
      const state = await new HttpDiscoveryService().makePick("key-12345678");
      expect(state.status).toBe("ready");
      const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
      expect(headers["Idempotency-Key"]).toBe("key-12345678");
    });

    it("leaves the profile cache alone when the pick is malformed", async () => {
      const other = "9a1d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7e";
      stubApi({
        "GET /v1/discovery/pick": () =>
          jsonResponse(200, {
            status: "ready",
            pick: pick({ counts: [1, 2], card: { profile: publicProfile(other), signals: [] } }),
            nextAt: NEXT,
          }),
      });
      await expect(new HttpDiscoveryService().pickState()).rejects.toMatchObject({ code: "bad_response" });
      expect(profileCache.get(other)).toBeUndefined();
    });

    it.each([
      ["an unknown status", { status: "maybe", pick: null, nextAt: NEXT }],
      ["a bad date", { status: "used", pick: pick(), nextAt: "soon" }],
      ["two counts", { status: "ready", pick: pick({ counts: [1, 2] }), nextAt: NEXT }],
      ["a fractional count", { status: "ready", pick: pick({ counts: [1.5, 2, 3] }), nextAt: NEXT }],
      ["an unknown cost", { status: "ready", pick: pick({ cost: "gold" }), nextAt: NEXT }],
      ["liked as text", { status: "ready", pick: pick({ liked: "yes" }), nextAt: NEXT }],
      ["an unknown missing item", { status: "incomplete", pick: null, nextAt: NEXT, missing: ["face"] }],
      ["an empty card", { status: "ready", pick: pick({ card: {} }), nextAt: NEXT }],
      ["a card without signals", { status: "ready", pick: pick({ card: { profile: publicProfile() } }), nextAt: NEXT }],
      ["a card with a broken profile", { status: "ready", pick: pick({ card: { profile: {}, signals: [] } }), nextAt: NEXT }],
      ["not an object", "ready"],
    ])("rejects %s instead of defaulting", async (_name, body) => {
      stubApi({ "GET /v1/discovery/pick": () => jsonResponse(200, body) });
      await expect(new HttpDiscoveryService().pickState()).rejects.toMatchObject({
        code: "bad_response",
      });
    });
  });
});
