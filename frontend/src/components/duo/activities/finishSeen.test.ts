import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishSeenKey, finishSeenKeys, removeAllStudentData } from "@/services/storage";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, StonePaperScissorsRun, ThisOrThatRun, WhoMoreLikelyRun } from "@/types";
import { FINISHES_KEPT, finishSeen, hasFinish, markFinishSeen, unseenFinish } from "./finishSeen";

// What this device has shown is remembered for the session too, so every test
// uses run ids of its own.
let next = 0;
const fresh = (name: string) => `${name}-${(next += 1)}`;

const sps = (over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun => ({
  id: fresh("sps"),
  kind: "stone_paper_scissors",
  status: "completed",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 2,
  completedAt: 2,
  version: 4,
  moment: { id: "m-1", createdAt: 2 },
  ended: false,
  rounds: [],
  score: { mine: 3, theirs: 1 },
  sealed: null,
  partnerThrew: false,
  winner: "me",
  ...over,
});

const likely = (over: Partial<WhoMoreLikelyRun> = {}): WhoMoreLikelyRun => ({
  id: fresh("wml"),
  kind: "who_more_likely",
  status: "completed",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 2,
  completedAt: 2,
  version: 3,
  moment: { id: "m-2", createdAt: 2 },
  ended: false,
  questionIds: ["a"],
  rounds: [{ questionId: "a", mine: "me", theirs: "them" }],
  sealed: [],
  partnerAnswered: [],
  ...over,
});

const withRuns = (...runs: Duo["runs"]): Duo => ({ ...newDuo("duo-1", "p" as ProfileId, 1), runs });

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("hasFinish", () => {
  // Every one of these screens ends on GameFinish (or the sealed summary): all five come back to it.
  it.each([
    "who_more_likely_after_dark",
    "never_have_i_ever_after_dark",
    "truth_or_dare",
    "egg_race",
    "swim_team",
  ] as const)("is an After dark game, %s, played to its end", (kind) => {
    expect(hasFinish({ ...sps(), kind } as unknown as Duo["runs"][number])).toBe(true);
  });

  it("is a Wave 1 game played to its end", () => {
    expect(hasFinish(sps())).toBe(true);
    expect(hasFinish(sps({ winner: "draw" }))).toBe(true);
    expect(hasFinish(likely())).toBe(true);
  });

  it("is never a game still going, or one ended early", () => {
    expect(hasFinish(sps({ status: "inProgress", winner: null }))).toBe(false);
    expect(hasFinish(sps({ winner: null, moment: null, ended: true }))).toBe(false);
  });

  it("is never a game whose screen has no finish to show", () => {
    const tot: ThisOrThatRun = {
      id: fresh("tot"),
      kind: "this_or_that",
      status: "completed",
      startedBy: "me",
      startedAt: 1,
      updatedAt: 2,
      completedAt: 2,
      version: 2,
      moment: null,
      ended: false,
      questionIds: [],
      rounds: [],
      sealed: [],
      partnerAnswered: [],
    };
    expect(hasFinish(tot)).toBe(false);
  });
});

describe("the finishes this device has shown", () => {
  it("keeps one key per run, holding when it was shown", () => {
    const run = sps();
    expect(finishSeen(run.id)).toBe(false);
    markFinishSeen(run.id, 1234);
    expect(finishSeen(run.id)).toBe(true);
    expect(window.localStorage.getItem(finishSeenKey(run.id))).toBe("1234");
  });

  it("is a run's latest finish until it's shown, then nothing", () => {
    const older = sps({ startedAt: 1 });
    const latest = sps({ startedAt: 5 });
    const duo = withRuns(older, latest);
    expect(unseenFinish(duo, "stone_paper_scissors")?.id).toBe(latest.id);
    markFinishSeen(latest.id);
    expect(unseenFinish(duo, "stone_paper_scissors")).toBeUndefined();
  });

  it("only ever asks about the latest run: an older unseen one stays history", () => {
    const older = sps({ startedAt: 1 });
    const latest = sps({ startedAt: 5, status: "inProgress", winner: null });
    expect(unseenFinish(withRuns(older, latest), "stone_paper_scissors")).toBeUndefined();
  });

  it(`remembers the latest ${FINISHES_KEPT}, forgetting the oldest`, () => {
    const ids = Array.from({ length: FINISHES_KEPT + 1 }, () => fresh("old"));
    ids.forEach((id, i) => markFinishSeen(id, 1000 + i));
    expect(finishSeenKeys()).toHaveLength(FINISHES_KEPT);
    expect(window.localStorage.getItem(finishSeenKey(ids[0] ?? ""))).toBeNull();
    expect(window.localStorage.getItem(finishSeenKey(ids.at(-1) ?? ""))).not.toBeNull();
  });

  it("still works, for this session, when storage refuses", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const run = sps();
    expect(unseenFinish(withRuns(run), "stone_paper_scissors")?.id).toBe(run.id);
    expect(() => markFinishSeen(run.id)).not.toThrow();
    expect(unseenFinish(withRuns(run), "stone_paper_scissors")).toBeUndefined();
  });

  it("goes with the rest of the students' data when the device is cleared", () => {
    markFinishSeen(fresh("cleared"));
    expect(finishSeenKeys()).toHaveLength(1);
    removeAllStudentData();
    expect(finishSeenKeys()).toHaveLength(0);
  });
});
