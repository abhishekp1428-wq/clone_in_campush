import { describe, expect, it, vi } from "vitest";
import type * as ActivitiesConfig from "@/config/activities";
import { afterDarkOn } from "@/lib/duo";
import { tonightsGame } from "@/lib/duoRecommendations";
import { gameCatalogue } from "@/lib/games/catalogue";
import { parseDuo } from "@/lib/parseDuo";
import { newDuo } from "@/state/duo/model";
import { applyAfterDark, withActivityRun, withActivityRuns, withServerDuo, type SocialState } from "@/state/social";
import type { ActivityKind, Duo, DuoActivityRun, DuoInvitation, DuoPresence, ProfileId, SharedMoment } from "@/types";

// Every game available, so only the After dark rule decides what's listed.
vi.mock("@/config/activities", async (importOriginal) => {
  const actual = await importOriginal<typeof ActivitiesConfig>();
  const activities = { ...actual.ACTIVITIES };
  for (const kind of Object.keys(activities) as ActivityKind[]) {
    activities[kind] = { ...activities[kind], available: true };
  }
  return { ...actual, ACTIVITIES: activities };
});

const AFTER_DARK: readonly ActivityKind[] = [
  "who_more_likely_after_dark",
  "never_have_i_ever_after_dark",
  "truth_or_dare",
  "egg_race",
  "swim_team",
];
const here: DuoPresence = { state: "online", room: null, activity: null };

function duoWith(mine: boolean, theirs: boolean): Duo {
  return { ...newDuo("duo-1", "p" as ProfileId, 1), afterDark: { mine, theirs } };
}

describe("After dark in the app", () => {
  it("is on only while both of you have it on", () => {
    expect(afterDarkOn(duoWith(false, false))).toBe(false);
    expect(afterDarkOn(duoWith(true, false))).toBe(false);
    expect(afterDarkOn(duoWith(false, true))).toBe(false);
    expect(afterDarkOn(duoWith(true, true))).toBe(true);
  });

  it("starts off for a new Duo", () => {
    expect(newDuo("duo-1", "p" as ProfileId, 1).afterDark).toEqual({ mine: false, theirs: false });
  });

  it("lists after dark games only when both are on", () => {
    const groups = (duo: Duo) => gameCatalogue(duo, here).map(({ group }) => group.id);
    expect(groups(duoWith(true, false))).not.toContain("afterDark");
    expect(groups(duoWith(false, true))).not.toContain("afterDark");
    const on = gameCatalogue(duoWith(true, true), here);
    expect(on.find(({ group }) => group.id === "afterDark")?.kinds).toEqual(expect.arrayContaining([...AFTER_DARK]));
  });

  it("never makes an after dark game tonight's pick", () => {
    const viewer = null;
    const partner = { interests: [], vibes: [], hangouts: [], rhythm: null, intent: null } as never;
    for (let day = 0; day < 60; day += 1) {
      const pick = tonightsGame(viewer, partner, duoWith(true, true), here, day * 86_400_000, "Kavya");
      expect(AFTER_DARK).not.toContain(pick.kind);
    }
  });

  it("takes both switches from the server", () => {
    const state = { duos: [] } as unknown as SocialState;
    const next = withServerDuo(state, {
      duoId: "duo-1",
      profileId: "p" as ProfileId,
      createdAt: 1,
      me: null,
      activity: null,
      afterDark: { mine: true, theirs: false },
    });
    expect(next.duos[0]?.afterDark).toEqual({ mine: true, theirs: false });
  });

  it("never trusts a switch saved on this device: it's the server's", () => {
    const saved = { ...duoWith(true, true) } as unknown as Record<string, unknown>;
    expect(parseDuo(saved)?.afterDark).toEqual({ mine: false, theirs: false });
  });

  it("drops every After dark run, moment and invitation from the phone once it's off", () => {
    const run = (id: string, kind: ActivityKind) => ({ id, kind }) as unknown as DuoActivityRun;
    const moment = (id: string, type: ActivityKind) => ({ id, type, runId: id }) as unknown as SharedMoment;
    const invite = (id: string, activity: ActivityKind | null) => ({ id, activity }) as unknown as DuoInvitation;
    const full: Duo = {
      ...duoWith(true, true),
      runs: [run("r1", "truth_or_dare"), run("r2", "this_or_that")],
      moments: [moment("m1", "egg_race"), moment("m2", "tic_tac_toe")],
      invitations: [invite("i1", "swim_team"), invite("i2", null)],
    };
    const state = { duos: [full] } as unknown as SocialState;
    const keep = (next: SocialState) => {
      const duo = next.duos[0]!;
      return [duo.runs.map((r) => r.id), duo.moments.map((m) => m.id), duo.invitations.map((i) => i.id)];
    };
    // The other phone switched off: the server says so.
    const synced = withServerDuo(state, {
      duoId: "duo-1",
      profileId: "p" as ProfileId,
      createdAt: 1,
      me: null,
      activity: null,
      afterDark: { mine: true, theirs: false },
    });
    expect(keep(synced)).toEqual([["r2"], ["m2"], ["i2"]]);
    // This phone switched off.
    expect(keep(applyAfterDark(state, "duo-1", { mine: false, theirs: true }))).toEqual([["r2"], ["m2"], ["i2"]]);
    // On for both: nothing is dropped.
    expect(keep(applyAfterDark(state, "duo-1", { mine: true, theirs: true }))).toEqual([
      ["r1", "r2"],
      ["m1", "m2"],
      ["i1", "i2"],
    ]);
  });

  it("never lets a late run response or listing put a hidden After dark run back", () => {
    const run = (id: string, kind: ActivityKind) =>
      ({
        id,
        kind,
        status: "inProgress",
        version: 1,
        startedBy: "me",
        startedAt: 1,
        updatedAt: 1,
        completedAt: null,
        ended: false,
        moment: null,
      }) as unknown as DuoActivityRun;
    const off = { ...duoWith(true, false), status: "active" as const };
    const state = { duos: [off] } as unknown as SocialState;
    const ids = (next: SocialState) => next.duos[0]!.runs.map((r) => r.id);
    // An answer sent before the switch went off comes back after it.
    expect(ids(withActivityRun(state, "duo-1", run("r1", "truth_or_dare"), "Kavya"))).toEqual([]);
    // A listing started before the switch.
    expect(
      ids(withActivityRuns(state, "duo-1", [run("r1", "truth_or_dare"), run("r2", "this_or_that")], "Kavya")),
    ).toEqual(["r2"]);
    // On for both, they're kept.
    const on = { duos: [{ ...off, afterDark: { mine: true, theirs: true } }] } as unknown as SocialState;
    expect(ids(withActivityRun(on, "duo-1", run("r1", "truth_or_dare"), "Kavya"))).toEqual(["r1"]);
  });
});
