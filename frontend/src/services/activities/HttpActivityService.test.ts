import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  ended: false,
  version: 3,
  moment: null,
};

const keyOf = (init: RequestInit | undefined) =>
  (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"];

describe("HttpActivityService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps whether a run was ended, played out or not", () => {
    const ended = toRun({
      ...base,
      status: "completed",
      completedAt: AT,
      ended: true,
      kind: "who_more_likely",
      questionIds: ["wml-a"],
      prompts: [],
      rounds: [],
      sealed: [],
      partnerAnswered: [],
    });
    expect(ended.ended).toBe(true);
    expect(ended.status).toBe("completed");
    expect(toRun({ ...base, kind: "song_swap", mine: null, theirs: null, partnerAnswered: false }).ended).toBe(false);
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

  it("reads an After Dark pack with its own cards, by id", () => {
    const run = toRun({
      ...base,
      kind: "who_more_likely_after_dark",
      questionIds: ["wmlad-03", "wmlad-07"],
      prompts: [
        { id: "wmlad-03", prompt: "plan a surprise and give it away by accident" },
        { id: "wmlad-07", prompt: "remember the exact date of a first conversation" },
      ],
      rounds: [],
      sealed: [],
      partnerAnswered: [],
    });
    expect(run).toMatchObject({
      kind: "who_more_likely_after_dark",
      prompts: {
        "wmlad-03": "plan a surprise and give it away by accident",
        "wmlad-07": "remember the exact date of a first conversation",
      },
    });
    expect(
      toRun({
        ...base,
        kind: "never_have_i_ever_after_dark",
        questionIds: ["nhiad-01"],
        prompts: [{ id: "nhiad-01", prompt: "had a crush on someone in my own class" }],
        rounds: [],
        sealed: [],
        partnerAnswered: [],
      }),
    ).toMatchObject({ kind: "never_have_i_ever_after_dark", prompts: { "nhiad-01": "had a crush on someone in my own class" } });
  });

  it("reads Who's More Likely and Never Have I Ever like the other question games", () => {
    expect(
      toRun({
        ...base,
        kind: "who_more_likely",
        questionIds: ["wml-a", "wml-b"],
        prompts: [],
        rounds: [{ questionId: "wml-a", mine: "me", theirs: "them" }],
        sealed: [{ questionId: "wml-b", mine: "them" }],
        partnerAnswered: [],
      }),
    ).toMatchObject({
      kind: "who_more_likely",
      rounds: [{ questionId: "wml-a", mine: "me", theirs: "them" }],
      sealed: [{ questionId: "wml-b", mine: "them" }],
    });
    expect(
      toRun({
        ...base,
        kind: "never_have_i_ever",
        questionIds: ["nhie-a"],
        prompts: [],
        rounds: [{ questionId: "nhie-a", mine: true, theirs: false }],
        sealed: [],
        partnerAnswered: ["nhie-b"],
      }),
    ).toMatchObject({
      kind: "never_have_i_ever",
      rounds: [{ questionId: "nhie-a", mine: true, theirs: false }],
      partnerAnswered: ["nhie-b"],
    });
  });

  it("reads Stone Paper Scissors with the score, the sealed throw and who won", () => {
    expect(
      toRun({
        ...base,
        kind: "stone_paper_scissors",
        rounds: [{ mine: "stone", theirs: "scissors", winner: "me" }],
        score: { mine: 1, theirs: 0 },
        sealed: "paper",
        partnerThrew: true,
        winner: null,
      }),
    ).toMatchObject({
      kind: "stone_paper_scissors",
      rounds: [{ mine: "stone", theirs: "scissors", winner: "me" }],
      score: { mine: 1, theirs: 0 },
      sealed: "paper",
      partnerThrew: true,
      winner: null,
    });
  });

  it("reads Name Place Animal Thing with the open round's clock in epoch ms", () => {
    const field = { mine: "Anu", mineScore: 10, theirs: "Arun", theirsScore: 5 };
    expect(
      toRun({
        ...base,
        kind: "name_place_animal_thing",
        rounds: [{ letter: "A", fields: { name: field, place: field, animal: field, thing: field } }],
        sealed: [0],
        partnerAnswered: [],
        openRound: 1,
        openLetter: "M",
        openedAt: AT,
        totals: { mine: 20, theirs: 10 },
        winner: null,
      }),
    ).toMatchObject({
      kind: "name_place_animal_thing",
      rounds: [{ letter: "A", fields: { name: field } }],
      sealed: [0],
      openRound: 1,
      openLetter: "M",
      openedAt: Date.parse(AT),
      totals: { mine: 20, theirs: 10 },
    });
    expect(
      toRun({
        ...base,
        kind: "name_place_animal_thing",
        rounds: [],
        sealed: [],
        partnerAnswered: [0],
        openRound: null,
        openLetter: null,
        openedAt: null,
        totals: { mine: 0, theirs: 0 },
        winner: "draw",
      }),
    ).toMatchObject({
      openRound: null,
      openLetter: null,
      openedAt: null,
      partnerAnswered: [0],
      winner: "draw",
    });
  });

  it("reads Book Cricket's innings, the target and the winner", () => {
    expect(
      toRun({
        ...base,
        kind: "book_cricket",
        batting: "them",
        target: 12,
        innings: [
          {
            batter: "me",
            balls: [
              { page: 44, result: "runs", runs: 4 },
              { page: 30, result: "out", runs: 0 },
            ],
            done: true,
            legalBalls: 2,
            out: true,
            total: 4,
          },
        ],
        winner: null,
      }),
    ).toMatchObject({
      kind: "book_cricket",
      batting: "them",
      target: 12,
      innings: [{ batter: "me", legalBalls: 2, out: true, total: 4, balls: [{ page: 44, result: "runs", runs: 4 }, { page: 30, result: "out", runs: 0 }] }],
      winner: null,
    });
  });

  it("maps each wave 2 run, including nulls and Rough Sketch point tuples", () => {
    const madeAt = Date.parse(AT);
    expect(
      toRun({
        ...base,
        kind: "tic_tac_toe",
        mark: "x",
        board: ["me", null, null, null, "them", null, null, null, null],
        moves: [{ by: "me", at: 4, madeAt: AT }],
        turn: "them",
        line: null,
        winner: null,
      }),
    ).toMatchObject({ kind: "tic_tac_toe", moves: [{ madeAt }], line: null, winner: null });
    expect(
      toRun({
        ...base,
        kind: "dots_and_boxes",
        lines: ["me", null],
        boxes: ["me", null],
        moves: [{ by: "me", at: 3, madeAt: AT, closed: [0, 1] }],
        turn: "me",
        score: { mine: 2, theirs: 0 },
        winner: null,
      }),
    ).toMatchObject({ kind: "dots_and_boxes", moves: [{ madeAt, closed: [0, 1] }] });
    expect(
      toRun({
        ...base,
        kind: "drop_four",
        columns: [["me"], [], [], [], [], [], []],
        moves: [{ by: "me", at: 0, madeAt: AT }],
        turn: "them",
        line: null,
        winner: null,
      }),
    ).toMatchObject({ kind: "drop_four", moves: [{ madeAt }], line: null });
    expect(
      toRun({
        ...base,
        kind: "petals",
        setter: "them",
        offers: null,
        word: null,
        hint: null,
        pattern: null,
        guesses: [],
        wrong: 0,
        turn: "them",
        winner: null,
      }),
    ).toMatchObject({ kind: "petals", offers: null, word: null, hint: null, pattern: null });
    expect(
      toRun({
        ...base,
        kind: "rough_sketch",
        drawer: "me",
        word: "Cutting chai",
        hasDrawing: true,
        strokes: [{ points: [[0, 0, 0], [500, 500, 400]] }, { points: [[10, 990, 900]] }],
        guesses: [],
        turn: "them",
        guessed: null,
      }),
    ).toMatchObject({
      kind: "rough_sketch",
      hasDrawing: true,
      strokes: [
        { points: [[0, 0, 0], [500, 500, 400]] },
        { points: [[10, 990, 900]] },
      ],
      guessed: null,
    });
  });

  it("ends an unfinished game and gives back the run", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/activity-runs/${RUN}/end`]: () =>
        jsonResponse(200, {
          ...base,
          kind: "stone_paper_scissors",
          status: "completed",
          rounds: [],
          score: { mine: 0, theirs: 0 },
          sealed: null,
          partnerThrew: false,
          winner: null,
        }),
    });
    const run = await new HttpActivityService().end(DUO, RUN);
    expect(run).toMatchObject({ kind: "stone_paper_scissors", status: "completed" });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(`/activity-runs/${RUN}/end`);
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

  describe("a run of a kind this build doesn't know (a newer server)", () => {
    const unknown = { ...base, kind: "not_a_real_game", board: [] };
    let warn: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    });
    afterEach(() => warn.mockRestore());

    it("is left out of the list, said once, and the rest still load", async () => {
      stubApi({
        [`GET /v1/duos/${DUO}/activity-runs`]: () =>
          jsonResponse(200, {
            items: [
              { ...base, id: "run-a", kind: "campus_bingo", mine: null, theirs: null, partnerAnswered: false },
              { ...unknown, id: "run-b" },
              { ...base, id: "run-c", kind: "song_swap", mine: null, theirs: null, partnerAnswered: false },
              { ...unknown, id: "run-d" },
            ],
          }),
      });
      const service = new HttpActivityService();
      expect((await service.list(DUO)).map((run) => run.id)).toEqual(["run-a", "run-c"]);
      expect((await service.list(DUO)).map((run) => run.id)).toEqual(["run-a", "run-c"]);
      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[0])).toContain("not_a_real_game");
    });

    it("is an error when it's the one run asked for", async () => {
      stubApi({ [`GET /v1/duos/${DUO}/activity-runs/${RUN}`]: () => jsonResponse(200, unknown) });
      await expect(new HttpActivityService().get(DUO, RUN)).rejects.toThrow(/not_a_real_game/);
    });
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
