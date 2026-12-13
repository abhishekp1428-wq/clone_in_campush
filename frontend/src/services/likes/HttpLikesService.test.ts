import { afterEach, describe, expect, it, vi } from "vitest";
import { publicProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpLikesService } from "./HttpLikesService";
import type { ServerMatch } from "./LikesService";

const ID = "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d";
const MATCH = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";

function quota(remaining: number) {
  return {
    planId: "free",
    allowance: 7,
    used: 7 - remaining,
    remaining,
    bonus: 0,
    refills: true,
    periodStart: "2026-09-21T10:00:00Z",
    periodEnd: "2026-09-28T10:00:00Z",
  };
}

const keyOf = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"];

describe("HttpLikesService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("likes by public id with a fresh idempotency key per tap", async () => {
    const fetchMock = stubApi({
      "POST /v1/likes": () =>
        jsonResponse(200, { outcome: "liked", quota: quota(6), matchId: null }),
    });
    const service = new HttpLikesService();
    const result = await service.like(ID);
    await service.like(ID);

    expect(result).toEqual({
      outcome: "liked",
      matchId: null,
      quota: {
        planId: "free",
        allowance: 7,
        used: 1,
        remaining: 6,
        bonus: 0,
        refills: true,
        periodStart: Date.parse("2026-09-21T10:00:00Z"),
        periodEnd: Date.parse("2026-09-28T10:00:00Z"),
        messageCharLimit: null,
      },
    });
    const [first, second] = fetchMock.mock.calls.map((call) => call[1]);
    expect(sentBody(first)).toEqual({ profileId: ID });
    expect(keyOf(first)).toMatch(/^[A-Za-z0-9_-]{8,128}$/);
    expect(keyOf(second)).not.toBe(keyOf(first)); // a second tap is a second request
  });

  it("tells the server a like came from the pick", async () => {
    const fetchMock = stubApi({
      "POST /v1/likes": () => jsonResponse(200, { outcome: "liked", quota: quota(7), matchId: null }),
    });
    await new HttpLikesService().like(ID, "pick");
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ profileId: ID, source: "pick" });
  });

  it("retries one tap with the same key, so the server never spends twice", async () => {
    vi.useFakeTimers();
    const responses = [
      problemResponse(503, "service_unavailable"),
      jsonResponse(200, { outcome: "liked", quota: quota(6), matchId: null }),
    ];
    const fetchMock = stubApi({ "POST /v1/likes": () => responses.shift() ?? new Response(null) });
    const pending = new HttpLikesService().like(ID);
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toMatchObject({ outcome: "liked" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, second] = fetchMock.mock.calls.map((call) => keyOf(call[1]));
    expect(second).toBe(first);
  });

  it("reports running out, and a match with its id", async () => {
    stubApi({
      "POST /v1/likes": () => jsonResponse(200, { outcome: "no_likes", quota: quota(0), matchId: null }),
    });
    const out = await new HttpLikesService().like(ID);
    expect(out.outcome).toBe("noLikes");
    expect(out.quota.remaining).toBe(0);

    stubApi({
      "POST /v1/likes": () => jsonResponse(200, { outcome: "matched", quota: quota(5), matchId: MATCH }),
    });
    expect(await new HttpLikesService().like(ID)).toMatchObject({ outcome: "matched", matchId: MATCH });
  });

  it("surfaces the server's refusals as errors", async () => {
    stubApi({ "POST /v1/likes": () => problemResponse(409, "already_passed") });
    await expect(new HttpLikesService().like(ID)).rejects.toMatchObject({ code: "already_passed" });
  });

  it("reads the quota, and every page of matches, each as it arrives", async () => {
    const OLDER = "7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
    let served = 0;
    const fetchMock = stubApi({
      "GET /v1/me/like-quota": () => jsonResponse(200, { ...quota(3), planId: "crush_plus_monthly" }),
      "GET /v1/matches": () => {
        const later = served++ > 0;
        return jsonResponse(200, {
          items: [
            {
              matchId: later ? OLDER : MATCH,
              createdAt: later ? "2026-09-20T08:30:00Z" : "2026-09-24T08:30:00Z",
              version: later ? 1 : 3,
              me: later
                ? { lastSeenAt: null, momentsSeenAt: null, muted: false }
                : { lastSeenAt: "2026-09-25T10:00:00Z", momentsSeenAt: null, muted: true },
              conversation: later
                ? { lastSeq: 0, last: null, unread: 0, partnerReadUpTo: null }
                : {
                    lastSeq: 4,
                    last: { from: "them", text: "See you at 5!", createdAt: "2026-09-25T11:00:00Z" },
                    unread: 2,
                    partnerReadUpTo: 3,
                  },
              activity: later ? { runs: 0, readyAt: null } : { runs: 3, readyAt: null },
              card: { profile: publicProfile(), signals: [] },
            },
          ],
          nextCursor: later ? null : "page-2",
        });
      },
    });
    const service = new HttpLikesService();
    expect(await service.quota()).toMatchObject({ planId: "crush_plus_monthly", remaining: 3 });
    const pages: ServerMatch[][] = [];
    await service.matches((page) => pages.push(page));
    expect(pages.map((page) => page.map((match) => match.matchId))).toEqual([[MATCH], [OLDER]]);
    const matches = pages.flat();
    const second = new URL(String(fetchMock.mock.calls[2]?.[0]), "http://localhost");
    expect(second.searchParams.get("cursor")).toBe("page-2");
    expect(matches[0]?.createdAt).toBe(Date.parse("2026-09-24T08:30:00Z"));
    expect(matches[0]?.card?.profile.id).toBe(ID);
    expect(matches[0]?.partnerProfileId).toBe(ID);
    expect(matches[0]?.partnerDeleted).toBe(false);
    // The student's own Duo state is the server's.
    expect(matches[0]?.version).toBe(3);
    expect(matches[0]?.me).toEqual({
      lastSeenAt: Date.parse("2026-09-25T10:00:00Z"),
      momentsSeenAt: null,
      muted: true,
    });
    expect(matches[1]?.me.lastSeenAt).toBeNull();
    // And the conversation at a glance.
    expect(matches[0]?.conversation).toEqual({
      lastSeq: 4,
      last: { from: "them", text: "See you at 5!", time: Date.parse("2026-09-25T11:00:00Z") },
      unread: 2,
      partnerReadUpTo: 3,
      // The matches list doesn't carry these; the open conversation's page does.
      partnerDeliveredUpTo: 0,
      partnerReadAt: null,
    });
    expect(matches[1]?.conversation.last).toBeNull();
    // And the activities at a glance.
    expect(matches[0]?.activity).toEqual({ runs: 3, readyAt: null });
  });

  it("surfaces quota and match-list failures instead of presenting empty defaults", async () => {
    stubApi({
      "GET /v1/me/like-quota": () => problemResponse(503, "service_unavailable"),
      "GET /v1/matches": () => problemResponse(503, "service_unavailable"),
    });
    const service = new HttpLikesService();
    await expect(service.quota()).rejects.toMatchObject({ code: "service_unavailable" });
    await expect(service.matches(() => undefined)).rejects.toMatchObject({ code: "service_unavailable" });
  });

  it("unmatches by match id", async () => {
    const fetchMock = stubApi({
      [`POST /v1/matches/${MATCH}/unmatch`]: () => new Response(null, { status: 204 }),
    });
    await new HttpLikesService().unmatch(MATCH);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
