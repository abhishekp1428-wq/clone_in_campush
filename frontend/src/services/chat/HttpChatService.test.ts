import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpChatService } from "./HttpChatService";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const AT = "2026-09-28T10:00:00Z";

function dto(seq: number, from: "me" | "them", text: string) {
  return {
    id: `m${seq}`,
    seq,
    from,
    text,
    createdAt: AT,
    reactions: [],
    clientMessageId: from === "me" ? `c${seq}` : null,
  };
}

const keyOf = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"];

describe("HttpChatService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a page, marking what the other person has read", async () => {
    const fetchMock = stubApi({
      [`GET /v1/duos/${DUO}/messages`]: () =>
        jsonResponse(200, {
          items: [dto(1, "me", "Hi"), dto(2, "them", "Hey!"), dto(3, "me", "Chai?")],
          hasOlder: true,
          partnerReadUpTo: 1,
        }),
    });
    const page = await new HttpChatService().page(DUO, { before: 4, limit: 3 });
    expect(page.hasOlder).toBe(true);
    expect(page.messages.map((m) => [m.seq, m.from, m.status])).toEqual([
      [1, "me", "read"],
      [2, "them", "sent"],
      [3, "me", "sent"],
    ]);
    expect(page.messages[0]?.clientId).toBe("c1");
    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
    expect(url.searchParams.get("before")).toBe("4");
    expect(url.searchParams.get("limit")).toBe("3");
  });

  it("sends with the app's id, which also makes a retry safe", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/messages`]: () => jsonResponse(201, dto(7, "me", "On my way")),
    });
    const message = await new HttpChatService().send(DUO, "client-abc123", "On my way");
    expect(message).toMatchObject({ seq: 7, status: "sent", clientId: "c7" });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(sentBody(init)).toEqual({ clientMessageId: "client-abc123", text: "On my way" });
    expect(keyOf(init)).toBe("client-abc123");
  });

  it("reacts, takes a reaction back, and marks read", async () => {
    const fetchMock = stubApi({
      [`PUT /v1/duos/${DUO}/messages/m2/reaction`]: () =>
        jsonResponse(200, { ...dto(2, "them", "Hey!"), reactions: [{ emoji: "❤️", from: "me" }] }),
      [`POST /v1/duos/${DUO}/messages/read`]: () => jsonResponse(200, { upToSeq: 2 }),
    });
    const service = new HttpChatService();
    const reacted = await service.react(DUO, "m2", "❤️");
    expect(reacted.reactions.map((r) => [r.emoji, r.from])).toEqual([["❤️", "me"]]);
    await service.react(DUO, "m2", null);
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({ emoji: null });
    expect(await service.markRead(DUO, 5)).toBe(2);
    expect(sentBody(fetchMock.mock.calls[2]?.[1])).toEqual({ upToSeq: 5 });
  });

  it("passes the server's refusals on", async () => {
    stubApi({
      [`POST /v1/duos/${DUO}/messages`]: () => problemResponse(410, "duo_ended"),
    });
    await expect(new HttpChatService().send(DUO, "client-abc123", "hi")).rejects.toMatchObject({
      status: 410,
    });
  });
});
