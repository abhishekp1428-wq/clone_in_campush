import { describe, expect, it } from "vitest";
import type { ServerMoment } from "@/services/duos/DuoService";
import type { Duo } from "@/types";
import { newDuo } from "./model";
import { withServerMoments } from "./moments";

const T0 = Date.UTC(2026, 9, 1, 12, 0, 0);

const PROFILE = {
  id: "prof-1",
  name: "Aarushi",
  age: 20,
  program: "Mathematics & Computing",
  year: "2nd year",
  photos: [],
  bio: "",
  interests: [],
  vibes: [],
  campusRhythm: [],
  firstHangout: [],
  prompts: [],
  intention: "something_real" as const,
  sharedContext: [],
} as unknown as Parameters<typeof newDuo>[1];

const duo = (): Duo => newDuo("duo-1" as Duo["id"], PROFILE, T0);

const moment = (over: Partial<ServerMoment> = {}): ServerMoment => ({
  id: "moment-1",
  kind: "song_loved",
  sourceKey: "song:trk-midnight-drive",
  runId: null,
  createdAt: T0 + 1000,
  ...over,
});

describe("the Duo's shared history from the server", () => {
  it("leaves an activity's moment for later while the other person's name isn't known", () => {
    const run = {
      id: "run-sps",
      kind: "stone_paper_scissors" as const,
      status: "completed" as const,
      startedBy: "me" as const,
      startedAt: T0,
      updatedAt: T0 + 1000,
      completedAt: T0 + 1000,
      ended: false,
      version: 5,
      moment: { id: "m-sps", createdAt: T0 + 1000 },
      rounds: [{ mine: "paper" as const, theirs: "stone" as const, winner: "me" as const }],
      score: { mine: 3, theirs: 1 },
      sealed: null,
      partnerThrew: false,
      winner: "them" as const,
    };
    const withRun: Duo = { ...duo(), runs: [run] };
    const server = moment({ id: "m-sps", kind: "stone_paper_scissors", sourceKey: "run:run-sps", runId: "run-sps" });
    expect(withServerMoments(withRun, [server, moment()], null).moments.map((m) => m.id)).toEqual(["moment-1"]);
    expect(withServerMoments(withRun, [server], "Aarushi").moments).toEqual([
      expect.objectContaining({ id: "m-sps", title: expect.stringMatching(/^Aarushi took it/) }),
    ]);
  });

  it("words a loved song from the catalogue, whatever is playing now", () => {
    const next = withServerMoments(duo(), [moment()], "Aarushi");
    expect(next.moments).toHaveLength(1);
    expect(next.moments[0]).toMatchObject({
      id: "moment-1",
      type: "song_loved",
      room: "music",
      runId: "song:trk-midnight-drive",
    });
    // The words come from the track, so the card is never blank.
    expect(next.moments[0]?.title).toContain("both loved");
  });

  it("keeps the history oldest first, however the page arrived", () => {
    const next = withServerMoments(
      duo(),
      [
        moment({ id: "newer", sourceKey: "song:trk-chai-2am", createdAt: T0 + 5000 }),
        moment({ id: "older", sourceKey: "song:trk-midnight-drive", createdAt: T0 + 1000 }),
      ],
      "Aarushi",
    );
    expect(next.moments.map((item) => item.id)).toEqual(["older", "newer"]);
  });

  it("does not duplicate a moment this session already showed", () => {
    const once = withServerMoments(duo(), [moment()], "Aarushi");
    const twice = withServerMoments(once, [moment()], "Aarushi");
    expect(twice.moments).toHaveLength(1);
    // Nothing changed, so the Duo is the same object and nothing re-renders.
    expect(twice).toBe(once);
  });

  it("skips a moment it cannot word rather than showing an empty card", () => {
    const unknownTrack = moment({ sourceKey: "song:trk-not-in-this-build" });
    expect(withServerMoments(duo(), [unknownTrack], "Aarushi").moments).toEqual([]);

    // An activity's moment needs its run, which loads with the Duo.
    const withoutRun = moment({
      id: "m-run",
      kind: "our_questions",
      sourceKey: "run:run-1",
      runId: "run-1",
    });
    expect(withServerMoments(duo(), [withoutRun], "Aarushi").moments).toEqual([]);
  });
});
