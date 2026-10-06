import { describe, expect, it } from "vitest";
import { parseDuo } from "@/lib/parseDuo";
import type {
  Duo,
  FirstHangoutRun,
  MoviePickRun,
  OurQuestionsRun,
  SongSwapRun,
  ThisOrThatRun,
} from "@/types";
import { parseAppState, saveAppState } from "../persistence";
import { initialSocialState } from "../social";
import { currentRun, withServerRun, withServerRuns } from "./activities";
import { newDuo } from "./model";

const T0 = Date.parse("2026-09-28T10:00:00Z");
const duo = (): Duo => newDuo("duo-1", "profile-1", T0);

const base = {
  startedBy: "me" as const,
  startedAt: T0,
  updatedAt: T0,
  completedAt: null,
  moment: null,
};

function written(overrides: Partial<OurQuestionsRun> = {}): OurQuestionsRun {
  return {
    ...base,
    id: "run-oq",
    kind: "our_questions",
    status: "readyToReveal",
    version: 3,
    questionId: "oq-small-thing",
    mine: "Rain on the roof.",
    theirs: null,
    partnerAnswered: true,
    ...overrides,
  };
}

const revealed = (overrides: Partial<OurQuestionsRun> = {}) =>
  written({
    status: "completed",
    version: 4,
    theirs: "Mango season.",
    completedAt: T0 + 1000,
    updatedAt: T0 + 1000,
    moment: { id: "moment-server-1", createdAt: T0 + 1000 },
    ...overrides,
  });

describe("server runs in a Duo", () => {
  it("keeps the newest version of a run and ignores an older copy", () => {
    const next = withServerRun(withServerRun(duo(), revealed(), "Aarushi", T0), written(), "Aarushi", T0);
    expect(next.runs).toHaveLength(1);
    expect(next.runs[0]?.status).toBe("completed");
  });

  it("words the server's moment when a run finishes, once, and suggests an opener only for a finish it saw", () => {
    const watched = withServerRun(withServerRun(duo(), written(), "Aarushi", T0), revealed(), "Aarushi", T0);
    expect(watched.moments).toEqual([
      expect.objectContaining({
        id: "moment-server-1",
        runId: "run-oq",
        room: "questions",
        type: "our_questions",
        title: "You answered your first question together.",
      }),
    ]);
    expect(watched.starter?.context).toContain("You both answered");
    // The same run again (a live event after the response) adds nothing.
    expect(withServerRun(watched, revealed(), "Aarushi", T0).moments).toHaveLength(1);

    // A run already finished when the Duo loads: its moment, but no opener.
    const loaded = withServerRuns(duo(), [revealed()], "Aarushi", T0);
    expect(loaded.moments).toHaveLength(1);
    expect(loaded.starter).toBeNull();
  });

  it("keeps no moment when the server kept none", () => {
    const game: ThisOrThatRun = {
      ...base,
      id: "run-tt",
      kind: "this_or_that",
      status: "completed",
      version: 9,
      questionIds: ["tt-calls"],
      rounds: [{ questionId: "tt-calls", mine: 0, theirs: 1 }],
      sealed: [],
      partnerAnswered: [],
    };
    expect(withServerRun(duo(), game, "Aarushi", T0).moments).toEqual([]);
  });

  it("puts both songs of a swap in the queue, and a chosen film in the Movie Room", () => {
    const swap: SongSwapRun = {
      ...base,
      id: "run-ss",
      kind: "song_swap",
      status: "completed",
      version: 5,
      mine: "trk-chai-2am",
      theirs: "trk-long-walk",
      partnerAnswered: true,
      moment: { id: "m-ss", createdAt: T0 },
    };
    const queued = withServerRun(duo(), swap, "Aarushi", T0);
    expect(queued.music.queue.map((item) => [item.trackId, item.addedBy])).toEqual([
      ["trk-chai-2am", "me"],
      ["trk-long-walk", "them"],
    ]);

    const pick: MoviePickRun = {
      ...base,
      id: "run-mp",
      kind: "movie_pick",
      status: "completed",
      version: 6,
      rounds: [{ optionIds: ["mov-lab-four"], mine: "mov-lab-four", theirs: "mov-lab-four", partnerPicked: true }],
      chosenId: "mov-lab-four",
      together: true,
      moment: { id: "m-mp", createdAt: T0 },
    };
    const next = withServerRun(duo(), pick, "Aarushi", T0);
    expect(next.movie.movieId).toBe("mov-lab-four");
    expect(next.moments[0]?.title).toContain("You both picked");
  });

  it("pins a saved first-hangout plan to the Duo", () => {
    const plan: FirstHangoutRun = {
      ...base,
      id: "run-fh",
      kind: "first_hangout",
      status: "completed",
      version: 7,
      mine: { where: ["Coffee"], mood: ["Chill"], when: ["Evening"] },
      theirs: { where: ["Coffee"], mood: ["Chill"], when: ["Weekend"] },
      partnerAnswered: true,
      saved: true,
      moment: null,
    };
    expect(withServerRun(duo(), plan, "Aarushi", T0).savedPlanRunId).toBe("run-fh");
  });

  it("finds the run a screen plays: the open one, else the newest", () => {
    const done = revealed({ id: "old" });
    const open = written({ id: "open", status: "inProgress", mine: null, updatedAt: T0 - 5 });
    const state = withServerRuns(duo(), [done, open], "Aarushi", T0);
    expect(currentRun(state, "our_questions")?.id).toBe("open");
    expect(currentRun(withServerRuns(duo(), [done], "Aarushi", T0), "our_questions")?.id).toBe("old");
  });
});

describe("Duos stored on this device", () => {
  const stored = {
    id: "duo-1",
    profileId: "profile-1",
    createdAt: T0,
    lastSeenAt: T0,
    runs: [{ id: "old-run", kind: "our_questions", status: "readyToReveal", theirs: "Simulated answer" }],
    moments: [{ id: "moment-1", type: "our_questions", title: "Simulated", runId: "old-run" }],
    starter: { context: "You both picked late-night chai.", text: "Where?" },
    music: { queue: [{ id: "q1", trackId: "trk-chai-2am", addedBy: "them" }], reactions: [] },
    invitations: [{ id: "inv-1", from: "them", room: "music", createdAt: T0, status: "pending" }],
    roomVisits: { music: T0 },
  };

  it("drops history saved before the partner was real (once), and never reads runs back", () => {
    const duoFromOldBuild = parseDuo(stored);
    expect(duoFromOldBuild).toMatchObject({
      runs: [],
      moments: [],
      starter: null,
      invitations: [],
      roomVisits: { music: T0 },
    });
    expect(duoFromOldBuild?.music.queue).toEqual([]);

    const sealed = parseDuo({ ...stored, sealed: true });
    expect(sealed?.runs).toEqual([]);
    expect(sealed?.moments).toHaveLength(1);
    expect(sealed?.music.queue).toHaveLength(1);
  });

  it("saves Duos sealed, without runs or the conversation", () => {
    const writes: string[] = [];
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(_key: string, value: string) {
      writes.push(value);
    };
    try {
      const withRun = withServerRun(duo(), written(), "Aarushi", T0);
      saveAppState("user-1", {
        settings: parseAppState(null).settings,
        social: { ...initialSocialState(), duos: [withRun] },
      });
    } finally {
      Storage.prototype.setItem = original;
    }
    const saved = JSON.parse(writes.at(-1) ?? "{}") as { social: { duos: Record<string, unknown>[] } };
    const [first] = saved.social.duos;
    expect(first?.sealed).toBe(true);
    expect(first?.runs).toEqual([]);
    expect(first?.messages).toEqual([]);
    expect(first?.activity).toBeUndefined();
  });
});
