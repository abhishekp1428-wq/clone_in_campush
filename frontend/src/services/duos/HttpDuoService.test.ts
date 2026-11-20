import { afterEach, describe, expect, it, vi } from "vitest";
import { publicProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpDuoService, toGames } from "./HttpDuoService";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const MEMBER = { lastSeenAt: "2026-09-26T10:00:00Z", momentsSeenAt: null, muted: false };

describe("HttpDuoService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads the Duo the server has, with the student's own state", async () => {
    stubApi({
      [`GET /v1/duos/${DUO}`]: () =>
        jsonResponse(200, {
          id: DUO,
          createdAt: "2026-09-24T08:30:00Z",
          version: 2,
          partner: { profile: publicProfile(), signals: [] },
          me: MEMBER,
          conversation: { lastSeq: 0, last: null, unread: 0, partnerReadUpTo: null },
          activity: { runs: 2, readyAt: "2026-09-26T09:00:00Z" },
          savedPlanRunId: "run-plan",
          games: {
            stone_paper_scissors: {
              played: 3,
              last: {
                winner: "draw",
                summary: "2 – 2",
                score: { mine: 2, theirs: 2 },
                at: "2026-09-27T12:00:00Z",
              },
            },
            this_or_that: {
              played: 1,
              last: { winner: null, summary: null, score: null, at: "2026-09-27T12:00:00Z" },
            },
            book_cricket: { played: 1, last: null },
          },
        }),
    });
    const duo = await new HttpDuoService().get(DUO);
    expect(duo.id).toBe(DUO);
    expect(duo.version).toBe(2);
    expect(duo.createdAt).toBe(Date.parse("2026-09-24T08:30:00Z"));
    expect(duo.partner.profile.id).toBe(publicProfile().id);
    expect(duo.me).toEqual({
      lastSeenAt: Date.parse("2026-09-26T10:00:00Z"),
      momentsSeenAt: null,
      muted: false,
    });
    expect(duo.activity).toEqual({ runs: 2, readyAt: Date.parse("2026-09-26T09:00:00Z") });
    expect(duo.savedPlanRunId).toBe("run-plan");
    expect(duo.games).toEqual({
      stone_paper_scissors: {
        played: 3,
        last: {
          winner: "draw",
          summary: "2 – 2",
          score: { mine: 2, theirs: 2 },
          at: Date.parse("2026-09-27T12:00:00Z"),
        },
      },
      this_or_that: {
        played: 1,
        last: { winner: null, summary: null, score: null, at: Date.parse("2026-09-27T12:00:00Z") },
      },
      book_cricket: { played: 1, last: null },
    });
  });

  it("skips a game kind this app doesn't know", () => {
    expect(
      toGames({
        book_cricket: { played: 2, last: null },
        chess_by_post: { played: 9, last: null },
      }),
    ).toEqual({ book_cricket: { played: 2, last: null } });
  });

  it("reads a Duo with no games played as having none", async () => {
    stubApi({
      [`GET /v1/duos/${DUO}`]: () =>
        jsonResponse(200, {
          id: DUO,
          createdAt: "2026-09-24T08:30:00Z",
          version: 1,
          partner: { profile: publicProfile(), signals: [] },
          me: MEMBER,
          conversation: { lastSeq: 0, last: null, unread: 0, partnerReadUpTo: null },
          activity: { runs: 0, readyAt: null },
          savedPlanRunId: null,
        }),
    });
    expect((await new HttpDuoService().get(DUO)).games).toEqual({});
  });

  it("says when a Duo has ended or isn't theirs", async () => {
    stubApi({
      [`GET /v1/duos/${DUO}`]: () => problemResponse(410, "duo_ended"),
      "GET /v1/duos/other": () => problemResponse(404, "duo_not_found"),
    });
    const service = new HttpDuoService();
    await expect(service.get(DUO)).rejects.toMatchObject({ status: 410, code: "duo_ended" });
    await expect(service.get("other")).rejects.toMatchObject({ status: 404 });
  });

  it("sends what was seen (never a time: the server stamps its own) and mute", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/seen`]: () => jsonResponse(200, MEMBER),
      [`PATCH /v1/duos/${DUO}/member-settings`]: () => jsonResponse(200, { ...MEMBER, muted: true }),
    });
    const service = new HttpDuoService();
    await service.markSeen(DUO, { duo: true });
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ duo: true, moments: false });
    expect((await service.setMuted(DUO, true)).muted).toBe(true);
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({ muted: true });
  });

  it("reports the other person in the Duo, as a Duo report", async () => {
    const fetchMock = stubApi({
      "POST /v1/reports": () => new Response(null, { status: 204 }),
    });
    await new HttpDuoService().report(DUO, "harassment", "  Wouldn't stop messaging.  ");
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({
      subjectType: "duo",
      subjectId: DUO,
      reason: "harassment",
      detail: "Wouldn't stop messaging.",
    });
  });
});
