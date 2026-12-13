import { describe, expect, it } from "vitest";
import type { NeverHaveIEverRun, WhoMoreLikelyRun } from "@/types";
import { likelyMoment, likelyStarter, neverLine, neverMoment, neverStarter } from "./activities";

const base = {
  status: "completed" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: 2,
  ended: false,
  version: 3,
  moment: null,
  sealed: [],
  partnerAnswered: [],
};

const likely = (rounds: WhoMoreLikelyRun["rounds"]): WhoMoreLikelyRun => ({
  ...base,
  id: "r",
  kind: "who_more_likely",
  questionIds: rounds.map((r) => r.questionId),
  rounds,
});
const never = (rounds: NeverHaveIEverRun["rounds"]): NeverHaveIEverRun => ({
  ...base,
  id: "r",
  kind: "never_have_i_ever",
  questionIds: rounds.map((r) => r.questionId),
  rounds,
});

describe("Who's More Likely words", () => {
  const agreed = likely([
    { questionId: "wml-proxy-attendance", mine: "them", theirs: "them" },
    { questionId: "wml-2am-maggi", mine: "me", theirs: "them" },
  ]);
  it("leads a moment with a round you agreed on, and counts them", () => {
    const moment = likelyMoment(agreed, "Kavya");
    expect(moment.title).toBe("You both said Kavya.");
    expect(moment.detail).toBe("Who's more likely to mark proxy for the whole bench · 1 of 2 the same");
  });
  it("words a moment with no agreement by the first round", () => {
    const moment = likelyMoment(likely([{ questionId: "wml-2am-maggi", mine: "me", theirs: "them" }]), "Kavya");
    expect(moment.title).toBe("You each pointed at yourselves.");
    expect(moment.detail).toBe("Who's more likely to finish a whole Maggi at 2 AM · 0 of 1 the same");
  });
  it("suggests the question's starter, from an agreed round first", () => {
    expect(likelyStarter(agreed, "Kavya")).toEqual({
      context: "You both said Kavya.",
      text: "Whose roll number do you know by heart?",
    });
  });
  it("has no starter without rounds", () => {
    expect(likelyStarter(likely([]), "Kavya")).toBeNull();
  });
});

describe("Never Have I Ever words", () => {
  it("names a statement you both have", () => {
    const run = never([
      { questionId: "nhie-bunked-lab-film", mine: false, theirs: false },
      { questionId: "nhie-bunked-lab-film", mine: true, theirs: true },
    ]);
    expect(neverMoment(run, "Kavya")).toEqual({
      title: "You both have bunked a lab to watch a film.",
      detail: "You've both done 1 of 2",
    });
  });
  it("names whose it is when only one has", () => {
    const run = never([{ questionId: "nhie-bunked-lab-film", mine: false, theirs: true }]);
    expect(neverMoment(run, "Kavya").title).toBe("Kavya has bunked a lab to watch a film.");
    const mine = never([{ questionId: "nhie-bunked-lab-film", mine: true, theirs: false }]);
    expect(neverMoment(mine, "Kavya").title).toBe("You have bunked a lab to watch a film.");
  });
  it("says so when neither has done any", () => {
    const run = never([{ questionId: "nhie-bunked-lab-film", mine: false, theirs: false }]);
    expect(neverMoment(run, "Kavya")).toEqual({
      title: "Neither of you has done any of it.",
      detail: "Neither of you has done that",
    });
  });
  it("only suggests a starter when one of you has", () => {
    const none = never([{ questionId: "nhie-bunked-lab-film", mine: false, theirs: false }]);
    expect(neverStarter(none, "Kavya")).toBeNull();
    const one = never([{ questionId: "nhie-bunked-lab-film", mine: false, theirs: true }]);
    expect(neverStarter(one, "Kavya")).toEqual({
      context: "Kavya has bunked a lab to watch a film.",
      text: "Which film is worth bunking a lab for?",
    });
  });
  it("states no outcome without rounds, or when unknown statements were dropped", () => {
    const neutral = { title: "You played Never Have I Ever together.", detail: "Played together" };
    expect(neverMoment(never([]), "Kavya")).toEqual(neutral);
    const dropped = never([{ questionId: "gone-from-content", mine: true, theirs: true }]);
    expect(neverMoment(dropped, "Kavya")).toEqual(neutral);
    const partly = never([
      { questionId: "nhie-bunked-lab-film", mine: false, theirs: false },
      { questionId: "gone-from-content", mine: true, theirs: false },
    ]);
    expect(neverMoment(partly, "Kavya")).toEqual(neutral);
  });
  it("counts several rounds in a sentence", () => {
    const none = never([
      { questionId: "nhie-bunked-lab-film", mine: false, theirs: false },
      { questionId: "nhie-bunked-lab-film", mine: false, theirs: false },
    ]);
    expect(neverMoment(none, "Kavya").detail).toBe("Neither of you has done any of these 2");
  });
  it("words a revealed round for both of you", () => {
    expect(neverLine({ questionId: "x", mine: true, theirs: true }, "Kavya")).toBe("You both have.");
    expect(neverLine({ questionId: "x", mine: true, theirs: false }, "Kavya")).toBe("You have. Kavya hasn't.");
    expect(neverLine({ questionId: "x", mine: false, theirs: true }, "Kavya")).toBe("Kavya has. You haven't.");
    expect(neverLine({ questionId: "x", mine: false, theirs: false }, "Kavya")).toBe("Neither of you has.");
  });
});
