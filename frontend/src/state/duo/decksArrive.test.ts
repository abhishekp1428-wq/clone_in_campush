// A finished game is worded from its game's question deck, which the app fetches
// the first time it's needed. Until it's in, the run is kept and nothing is said
// of it: no moment, no opener, and never a card id where words belong.
import { describe, expect, it, vi } from "vitest";
import type { Duo, NeverHaveIEverRun, OurQuestionsRun, ThisOrThatRun } from "@/types";

/** The state rules as the app first starts them: no deck fetched yet. */
async function fresh() {
  vi.resetModules();
  const decks = await import("@/data/decks");
  const { starterFor, withServerRun, withServerRuns } = await import("./activities");
  const { withServerMoments } = await import("./moments");
  const { newDuo } = await import("./model");
  return { decks, starterFor, withServerRun, withServerRuns, withServerMoments, newDuo };
}

const T0 = Date.parse("2026-09-28T10:00:00Z");
const base = {
  startedBy: "me" as const,
  startedAt: T0,
  updatedAt: T0 + 1000,
  completedAt: T0 + 1000,
  ended: false,
  version: 4,
  moment: { id: "moment-1", createdAt: T0 + 1000 },
};

const hand: ThisOrThatRun = {
  ...base,
  id: "run-hand",
  kind: "this_or_that",
  status: "completed",
  hand: true,
  questionIds: ["tt-calls", "tt-chai"],
  rounds: [
    { questionId: "tt-calls", mine: 0, theirs: 1, mineFlag: false, theirsFlag: false },
    { questionId: "tt-chai", mine: 1, theirs: 1, mineFlag: false, theirsFlag: false },
  ],
  sealed: [],
  partnerAnswered: [],
  partnerProgress: 2,
};
const underWay: ThisOrThatRun = { ...hand, status: "inProgress", version: 3, completedAt: null, moment: null };

const moment = (duo: Duo) => duo.moments.map(({ title, detail }) => ({ title, detail }));

describe("a finished game whose deck hasn't arrived", () => {
  it("is kept, and words nothing", async () => {
    const { withServerRun, newDuo } = await fresh();
    const duo = withServerRun(withServerRun(newDuo("duo-1", "profile-1", T0), underWay, "Kavya"), hand, "Kavya");
    expect(duo.runs[0]).toMatchObject({ id: "run-hand", status: "completed" });
    expect(duo.moments).toEqual([]);
    expect(duo.starter).toBeNull();
  });

  it("has no opener", async () => {
    const { starterFor } = await fresh();
    expect(starterFor(hand, "Kavya")).toBeNull();
  });

  it("leaves a moment the server lists for it out until the deck is in", async () => {
    const { withServerMoments, newDuo } = await fresh();
    const duo = { ...newDuo("duo-1", "profile-1", T0), runs: [hand] };
    const listed = [
      { id: "moment-1", kind: "this_or_that" as const, sourceKey: "run:run-hand", runId: "run-hand", createdAt: T0 },
    ];
    expect(withServerMoments(duo, listed, "Kavya").moments).toEqual([]);
  });

  it("is worded as it was before once the deck is in, the next time the run is seen", async () => {
    const { decks, withServerRun, withServerRuns, newDuo } = await fresh();
    const unworded = withServerRun(newDuo("duo-1", "profile-1", T0), hand, "Kavya");
    expect(unworded.moments).toEqual([]);

    await decks.loadDeck("this_or_that");
    expect(moment(withServerRuns(unworded, [hand], "Kavya"))).toEqual([
      { title: "You both picked morning coffee.", detail: "Morning\u00a0coffee" },
    ]);
  });

  it("is worded at once when its deck arrived first", async () => {
    const { decks, withServerRun, newDuo } = await fresh();
    await decks.loadDeck("this_or_that");
    const duo = withServerRun(withServerRun(newDuo("duo-1", "profile-1", T0), underWay, "Kavya"), hand, "Kavya");
    expect(moment(duo)).toEqual([{ title: "You both picked morning coffee.", detail: "Morning\u00a0coffee" }]);
    expect(duo.starter).toEqual({
      context: "You both picked morning coffee.",
      text: "Black, or with milk and sugar?",
    });
  });
});

describe("a finished game that has no deck to wait for", () => {
  it("is worded without one", async () => {
    const { withServerRun, newDuo } = await fresh();
    const written: OurQuestionsRun = {
      ...base,
      id: "run-oq",
      kind: "our_questions",
      status: "completed",
      questionId: "oq-small-thing",
      mine: "Rain on the roof.",
      theirs: "Mango season.",
      partnerAnswered: true,
    };
    expect(moment(withServerRun(newDuo("duo-1", "profile-1", T0), written, "Kavya"))).toHaveLength(1);
  });

  it("is worded for an After dark pack, whose cards are never quoted", async () => {
    const { withServerRun, newDuo } = await fresh();
    const pack: NeverHaveIEverRun = {
      ...base,
      id: "run-dark",
      kind: "never_have_i_ever_after_dark",
      status: "completed",
      questionIds: ["card-1"],
      prompts: { "card-1": "hidden" },
      rounds: [{ questionId: "card-1", mine: true, theirs: true }],
      sealed: [],
      partnerAnswered: [],
    };
    expect(moment(withServerRun(newDuo("duo-1", "profile-1", T0), pack, "Kavya"))).toEqual([
      { title: "You played Never Have I Ever: After Dark together.", detail: "After dark" },
    ]);
  });
});
