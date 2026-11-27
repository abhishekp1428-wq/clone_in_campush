import { describe, expect, it } from "vitest";
import { answered } from "@/components/duo/activities/answered";
import { momentText, starterFor } from "@/state/duo/activities";
import { newDuo } from "@/state/duo/model";
import type { DuoActivityRun, EggRaceRun, ProfileId, SwimTeamRun, TruthOrDareRun } from "@/types";
import { partnerMoved } from "./moves";

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
};
const CARD = "A test card, not from the deck?";
const duo = newDuo("duo-1", "p" as ProfileId, 1);
const momentFor = (run: DuoActivityRun, name: string) => momentText(duo, run, name);

const tod = (over: Partial<TruthOrDareRun> = {}): TruthOrDareRun => ({
  ...base,
  kind: "truth_or_dare",
  turns: [],
  turn: "me",
  turnNumber: 1,
  ...over,
});
const egg = (over: Partial<EggRaceRun> = {}): EggRaceRun => ({
  ...base,
  kind: "egg_race",
  cols: 12,
  rows: 16,
  walls: "f".repeat(192),
  start: [0, 0],
  egg: [11, 15],
  mine: null,
  theirs: null,
  partnerFinished: false,
  winner: null,
  ...over,
});
const swim = (over: Partial<SwimTeamRun> = {}): SwimTeamRun => ({
  ...base,
  kind: "swim_team",
  role: "left",
  seed: 7,
  submitted: false,
  distance: null,
  ...over,
});

describe("Truth or Dare, Egg Race and Swim Team runs", () => {
  it("know which of the viewer's answers landed", () => {
    const picked = tod({ turns: [{ number: 1, by: "me", choice: "truth", card: CARD, outcome: null, text: null }] });
    expect(answered(picked, "t1-pick")).toBe(true);
    expect(answered(picked, "t1")).toBe(false);
    expect(answered(tod({ turns: [{ ...picked.turns[0]!, outcome: "skipped" }] }), "t1")).toBe(true);
    expect(answered(egg(), "run")).toBe(false);
    expect(answered(egg({ mine: { moves: "RD", timeMs: 900 } }), "run")).toBe(true);
    expect(answered(swim({ submitted: true }), "result")).toBe(true);
  });

  it("say when the other person has moved and it's the viewer's go", () => {
    expect(partnerMoved(tod({ turn: "me", turnNumber: 1 }))).toBe(false);
    const theirs = { number: 1, by: "them" as const, choice: "dare" as const, card: CARD, outcome: "done" as const, text: null };
    expect(partnerMoved(tod({ turn: "me", turnNumber: 2, turns: [theirs] }))).toBe(true);
    expect(partnerMoved(egg({ partnerFinished: true }))).toBe(true);
    expect(partnerMoved(egg({ partnerFinished: true, mine: { moves: "R", timeMs: 900 } }))).toBe(false);
    expect(partnerMoved(swim())).toBe(false);
  });

  it("word their moments without a card's words", () => {
    const done = tod({
      status: "completed",
      turn: null,
      turnNumber: 6,
      turns: [{ number: 1, by: "me", choice: "truth", card: CARD, outcome: "answered", text: "My answer" }],
    });
    const moment = momentFor(done, "Kavya");
    expect(moment).not.toBeNull();
    expect(JSON.stringify(moment)).not.toContain(CARD);
    expect(JSON.stringify(moment)).not.toContain("My answer");
    expect(
      momentFor(egg({ status: "completed", winner: "them", mine: { moves: "R", timeMs: 41_260 }, theirs: { moves: "R", timeMs: 38_000 } }), "Kavya")?.title,
    ).toBe("Kavya found the egg first.");
    expect(momentFor(swim({ status: "completed", distance: 212_700 }), "Kavya")?.title).toBe("You swam 212 m together.");
  });

  it("word the After Dark packs' moments without their cards", () => {
    const packBase = { ...base, status: "completed" as const, completedAt: 2, sealed: [], partnerAnswered: [] };
    const likely = momentFor(
      {
        ...packBase,
        kind: "who_more_likely_after_dark",
        questionIds: ["wmlad-01"],
        prompts: { "wmlad-01": CARD },
        rounds: [{ questionId: "wmlad-01", mine: "me", theirs: "me" }],
      },
      "Kavya",
    );
    const never = momentFor(
      {
        ...packBase,
        kind: "never_have_i_ever_after_dark",
        questionIds: ["nhiad-01"],
        prompts: { "nhiad-01": CARD },
        rounds: [{ questionId: "nhiad-01", mine: true, theirs: true }],
      },
      "Kavya",
    );
    for (const moment of [likely, never]) {
      expect(moment).not.toBeNull();
      expect(JSON.stringify(moment)).not.toContain(CARD);
    }
  });

  it("never put an After dark game in the chat as a suggestion", () => {
    expect(starterFor(tod({ status: "completed" }), "Kavya")).toBeNull();
    expect(starterFor(egg({ status: "completed" }), "Kavya")).toBeNull();
    expect(starterFor(swim({ status: "completed" }), "Kavya")).toBeNull();
  });
});
