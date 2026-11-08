import { afterEach, describe, expect, it, vi } from "vitest";
import { inviteMessage, redeemProblem, whatsAppLink } from "@/lib/invite";
import { indiaDay } from "@/lib/checkIn";
import { ApiError } from "@/services/api";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpEngagementService } from "./HttpEngagementService";

const INVITE = {
  code: "K7Q2MX",
  friendsJoined: 2,
  swapsEarned: 11,
  redeemUntil: "2026-11-20T10:00:00Z",
  joinBonus: 3,
  crushBonus: 5,
  crushPlusBonus: 10,
  monthlyLimit: 10,
};

describe("HttpEngagementService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads the invite with the server's own numbers", async () => {
    stubApi({ "GET /v1/me/invite": () => jsonResponse(200, INVITE) });
    expect(await new HttpEngagementService().invite()).toEqual({
      ...INVITE,
      redeemUntil: Date.parse("2026-11-20T10:00:00Z"),
    });
  });

  it("has no redeem date once a code was used", async () => {
    stubApi({ "GET /v1/me/invite": () => jsonResponse(200, { ...INVITE, redeemUntil: null }) });
    expect((await new HttpEngagementService().invite()).redeemUntil).toBeNull();
  });

  it("sends the code as typed, once, and reports the swaps", async () => {
    const fetchMock = stubApi({
      "POST /v1/me/invite/redeem": () => jsonResponse(200, { bonus: 3 }),
    });
    expect(await new HttpEngagementService().redeem("k7q-2mx")).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ code: "k7q-2mx" });
  });

  it("does not retry a refused code", async () => {
    const fetchMock = stubApi({
      "POST /v1/me/invite/redeem": () =>
        problemResponse(404, "invite_code_not_found", { title: "That code doesn't match anyone." }),
    });
    await expect(new HttpEngagementService().redeem("ZZZZZZ")).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("checks in and reads the streak", async () => {
    stubApi({
      "POST /v1/me/check-in": () =>
        jsonResponse(200, {
          streakDays: 3,
          rewarded: true,
          daysToReward: 3,
          rewardsLeftThisMonth: 3,
        }),
    });
    expect(await new HttpEngagementService().checkIn()).toEqual({
      streakDays: 3,
      rewarded: true,
      daysToReward: 3,
      rewardsLeftThisMonth: 3,
    });
  });
});

describe("the invite's words", () => {
  it("names the site and the code, and the link carries them", () => {
    const message = inviteMessage({ code: "K7Q2MX", joinBonus: 3 });
    expect(message).toContain("https://campuscrush.cc");
    expect(message).toContain("K7Q2MX");
    expect(message).toContain("3 free swaps");
    expect(decodeURIComponent(whatsAppLink(message).split("text=")[1] ?? "")).toBe(message);
  });

  it("passes on the server's reason for a refused code, and words a lockout", () => {
    const refused = new ApiError({
      kind: "http",
      status: 422,
      code: "own_invite_code",
      title: "That's your own code. Share it with a friend.",
    });
    expect(redeemProblem(refused)).toBe("That's your own code. Share it with a friend.");
    const locked = new ApiError({ kind: "http", status: 429, code: "rate_limited", title: "x" });
    expect(redeemProblem(locked)).toMatch(/Wait an hour/);
  });
});

describe("the India day", () => {
  it("turns over at 18:30 UTC, India's midnight", () => {
    expect(indiaDay(Date.parse("2026-12-01T18:20:00Z"))).toBe("2026-12-01");
    expect(indiaDay(Date.parse("2026-12-01T18:40:00Z"))).toBe("2026-12-02");
  });
});
