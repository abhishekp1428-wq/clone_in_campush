import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpActivityService, toRun } from "./HttpActivityService";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const RUN = "7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const AT = "2026-09-28T10:00:00Z";

const base = {
  id: RUN,
  status: "inProgress" as const,
  startedBy: "them" as const,
  startedAt: AT,
  updatedAt: AT,
  completedAt: null,
  version: 3,
  moment: null,
};

const keyOf = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"];

describe("HttpActivityService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads a choice game as the viewer may see it: revealed rounds, own sealed picks, theirs only as answered", () => {
    const run = toRun({
      ...base,
      kind: "this_or_that",
      questionIds: ["tt-a", "tt-b", "tt-c"],
      rounds: [{ questionId: "tt-a", mine: 1, theirs: 0 }],
      sealed: [{ questionId: "tt-b", mine: 1 }],
      partnerAnswered: ["tt-c"],
    });
    expect(run).toMatchObject({
      kind: "this_or_that",
      startedBy: "them",
      startedAt: Date.parse(AT),
      version: 3,
      rounds: [{ questionId: "tt-a", mine: 1, theirs: 0 }],
      sealed: [{ questionId: "tt-b", mine: 1 }],
      partnerAnswered: ["tt-c"],
    });
  });

  it("reads Two Truths without the lie until it's shown", () => {
    const run = toRun({
      ...base,
      kind: "two_truths",
      author: "them",
      statements: ["One.", "Two.", "Three."],
      lieIndex: null,
      guess: null,
    });
    expect(run).toMatchObject({ author: "them", statements: ["One.", "Two.", "Three."], lieIndex: null });
  });

  it("reads written answers, plans and movie rounds with the other side hidden until revealed", () => {
    expect(
      toRun({ ...base, kind: "campus_memory", questionId: "cm-x", mine: "Mine", theirs: null, partnerAnswered: true }),
    ).toMatchObject({ kind: "campus_memory", mine: "Mine", theirs: null, partnerAnswered: true });
    expect(
      toRun({
        ...base,
        kind: "first_hangout",
        status: "completed",
        mine: { where: ["Coffee"], mood: ["Chill"], when: ["Evening"] },
        theirs: { where: ["Coffee"], mood: ["Adventurous"], when: ["Weekend"] },
        partnerAnswered: true,
        saved: true,
        moment: { id: "m1", kind: "first_hangout", createdAt: AT },
      }),
    ).toMatchObject({ saved: true, moment: { id: "m1", createdAt: Date.parse(AT) } });
    expect(
      toRun({
        ...base,
        kind: "movie_pick",
        rounds: [{ optionIds: ["a", "b"], mine: "a", theirs: null, partnerPicked: false }],
        chosenId: null,
        together: null,
      }),
    ).toMatchObject({ rounds: [{ mine: "a", theirs: null, partnerPicked: false }], chosenId: null });
  });

  it("starts or resumes a run, and lists a Duo's runs", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/activity-runs`]: () =>
        jsonResponse(201, { ...base, kind: "song_swap", mine: null, theirs: null, partnerAnswered: false }),
      [`GET /v1/duos/${DUO}/activity-runs`]: () =>
        jsonResponse(200, {
          items: [{ ...base, kind: "campus_bingo", mine: ["bingo-chai"], theirs: null, partnerAnswered: false }],
        }),
    });
    const service = new HttpActivityService();
    expect((await service.start(DUO, "song_swap")).kind).toBe("song_swap");
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ kind: "song_swap" });
    const runs = await service.list(DUO, { kind: "campus_bingo", limit: 10 });
    expect(runs.map((run) => run.kind)).toEqual(["campus_bingo"]);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("kind=campus_bingo&limit=10");
  });

  it("seals an answer under its command id, which is also its idempotency key", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/activity-runs/${RUN}/answers`]: () =>
        jsonResponse(201, {
          ...base,
          kind: "our_questions",
          status: "waitingForPartner",
          questionId: "oq-x",
          mine: "Rain.",
          theirs: null,
          partnerAnswered: false,
        }),
    });
    const run = await new HttpActivityService().answer(DUO, RUN, "command-123", "answer", {
      type: "text",
      text: "Rain.",
    });
    expect(run.status).toBe("waitingForPartner");
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({
      clientCommandId: "command-123",
      roundKey: "answer",
      answer: { type: "text", text: "Rain." },
    });
    expect(keyOf(fetchMock.mock.calls[0]?.[1])).toBe("command-123");
  });

  it("says when a reveal comes too early", async () => {
    stubApi({
      [`POST /v1/duos/${DUO}/activity-runs/${RUN}/reveal`]: () => problemResponse(425, "not_ready"),
    });
    await expect(new HttpActivityService().reveal(DUO, RUN)).rejects.toMatchObject({
      status: 425,
      code: "not_ready",
    });
  });
});
