import { describe, expect, it } from "vitest";
import type { Duo } from "@/types";
import { newDuo } from "./duo/model";
import { initialSocialState, withServerDuo, withServerGames, type ServerDuo, type SocialState } from "./social";

const PROFILE = "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d";
const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const T0 = Date.parse("2026-09-24T08:30:00Z");

function server(overrides: Partial<ServerDuo> = {}): ServerDuo {
  return {
    duoId: DUO,
    profileId: PROFILE,
    createdAt: T0,
    me: { lastSeenAt: null, momentsSeenAt: null, muted: false },
    activity: null,
    ...overrides,
  };
}

function withDuos(...duos: Duo[]): SocialState {
  return { ...initialSocialState(), duos };
}

const message = {
  id: "m1",
  clientId: "c1",
  seq: 1,
  from: "me" as const,
  text: "Hi!",
  time: T0,
  status: "sent" as const,
  reactions: [],
  editedAt: null,
  deleted: false,
};

describe("withServerDuo", () => {
  it("adds the server's Duo under the server's id", () => {
    const state = withServerDuo(initialSocialState(), server());
    expect(state.duos.map((duo) => [duo.id, duo.profileId, duo.status])).toEqual([
      [DUO, PROFILE, "active"],
    ]);
  });

  it("renames a Duo kept under the old id, keeping what's on this device", () => {
    const legacy = { ...newDuo(`duo-${PROFILE}`, PROFILE, T0), messages: [message] };
    const state = withServerDuo(withDuos(legacy), server());
    expect(state.duos).toHaveLength(1);
    expect(state.duos[0]?.id).toBe(DUO);
    expect(state.duos[0]?.messages).toEqual([message]);
  });

  it("takes mute from the server, and seen times only forward", () => {
    const local = { ...newDuo(DUO, PROFILE, T0), lastSeenAt: T0 + 5_000, momentsSeenAt: T0 };
    const state = withServerDuo(
      withDuos(local),
      server({ me: { lastSeenAt: T0 + 1_000, momentsSeenAt: T0 + 9_000, muted: true } }),
    );
    expect(state.duos[0]).toMatchObject({
      muted: true,
      lastSeenAt: T0 + 5_000, // the device had seen more than it had told the server
      momentsSeenAt: T0 + 9_000,
    });
  });

  it("starts afresh a Duo that ended here but is open on the server", () => {
    const ended: Duo = { ...newDuo(DUO, PROFILE, T0), status: "ended", endedAt: T0 + 1 };
    const state = withServerDuo(withDuos(ended), server({ createdAt: T0 + 60_000 }));
    expect(state.duos[0]).toMatchObject({ id: DUO, status: "active", endedAt: null });
  });

  it("changes nothing when the server lists the same games in another order", () => {
    const last = { winner: "them" as const, summary: null, score: { mine: 22, theirs: 23 }, at: T0 };
    const state = withServerDuo(
      initialSocialState(),
      server({ games: { book_cricket: { played: 2, last }, this_or_that: { played: 1, last: null } } }),
    );
    const reordered = server({
      games: {
        this_or_that: { last: null, played: 1 },
        book_cricket: { last: { at: T0, score: { theirs: 23, mine: 22 }, summary: null, winner: "them" }, played: 2 },
      },
    });
    expect(withServerDuo(state, reordered)).toBe(state);
    // A real change still counts.
    const played = server({ games: { book_cricket: { played: 3, last }, this_or_that: { played: 1, last: null } } });
    expect(withServerDuo(state, played)).not.toBe(state);
  });

  it("changes nothing when there's nothing new", () => {
    const state = withServerDuo(initialSocialState(), server());
    expect(withServerDuo(state, server())).toBe(state);
    expect(withServerDuo(state, server({ me: null }))).toBe(state);
  });
});

describe("withServerGames", () => {
  const sps = { stone_paper_scissors: { played: 1, last: { winner: "me" as const, summary: "3–1", score: { mine: 3, theirs: 1 }, at: T0 } } };

  it("takes the server's games summary for the Duo, and nothing else", () => {
    const state = withServerDuo(initialSocialState(), server());
    const next = withServerGames(state, DUO, sps);
    expect(next.duos[0]?.games).toEqual(sps);
    expect({ ...next.duos[0], games: {} }).toEqual(state.duos[0]);
  });

  it("changes nothing when the summary is the same, or the Duo has ended or isn't here", () => {
    const state = withServerGames(withServerDuo(initialSocialState(), server()), DUO, sps);
    expect(withServerGames(state, DUO, { stone_paper_scissors: { ...sps.stone_paper_scissors } })).toBe(state);
    expect(withServerGames(state, "duo-elsewhere", {})).toBe(state);
    const ended = withDuos({ ...newDuo(DUO, PROFILE, T0), status: "ended" });
    expect(withServerGames(ended, DUO, sps)).toBe(ended);
  });
});
