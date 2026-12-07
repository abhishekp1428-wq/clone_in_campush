import { describe, expect, it } from "vitest";
import type { ContextTraits } from "./sharedContext";
import type { Duo, DuoActivityRun, DuoPresence } from "@/types";
import { ROOMS } from "@/config/rooms";
import { hangoutOpen, tonightsGame } from "./duoRecommendations";

function duo(over: Partial<Duo> = {}): Duo {
  return { id: "d1", runs: [], games: {}, roomVisits: {}, createdAt: 0, ...over } as unknown as Duo;
}
const presence = (state: DuoPresence["state"]): DuoPresence => ({ state, room: null, activity: null });
const traits = (over: Partial<ContextTraits> = {}): ContextTraits => ({
  interests: [], vibes: [], campusRhythm: [], firstHangout: [], intention: "", ...over,
});
const done = { kind: "this_or_that", status: "completed" } as unknown as DuoActivityRun;
const DAY = 864e5;
const played = (...kinds: string[]) =>
  Object.fromEntries(kinds.map((k) => [k, { played: 1, last: null }])) as Duo["games"];

describe("Movie is open from day one", () => {
  // The Duo home's Hang out shows it open on a new Duo (pages/duo/DuoHome.test.tsx).
  it("is a starter room, so a visit to it doesn't count as warming up", () => {
    expect(ROOMS.movie.starter).toBe(true);
    expect(hangoutOpen(duo({ roomVisits: { movie: 5 } }))).toBe(false);
  });
});

describe("hangoutOpen", () => {
  it("is closed for a new Duo and for a visit to a starter room", () => {
    expect(hangoutOpen(duo())).toBe(false);
    expect(hangoutOpen(duo({ roomVisits: { music: 5 } }))).toBe(false);
  });
  it("opens after a completed run or a visit to a non-starter room", () => {
    expect(hangoutOpen(duo({ runs: [done] }))).toBe(true);
    expect(hangoutOpen(duo({ roomVisits: { campus: 5 } }))).toBe(true);
  });
  it("stays closed after a game that was ended: it wasn't played", () => {
    const ended = { ...done, ended: true } as DuoActivityRun;
    expect(hangoutOpen(duo({ runs: [ended] }))).toBe(false);
  });
});

describe("tonightsGame", () => {
  const me = traits({ firstHangout: ["Coffee & conversation"], vibes: ["Funny"] });
  const them = traits({ firstHangout: ["Coffee & conversation"], vibes: ["Funny"] });
  const someDone = (games: Duo["games"]) => duo({ runs: [done], games });

  it("starts a new Duo with This or That and a shared reason", () => {
    const pick = tonightsGame(me, them, duo(), presence("online"), 0, "Kavya");
    expect(pick.kind).toBe("this_or_that");
    expect(pick.reason).toBe("You're both funny.");
  });
  it("still starts with This or That after a game that was only ended: it wasn't played", () => {
    const ended = { kind: "stone_paper_scissors", status: "completed", ended: true } as unknown as DuoActivityRun;
    const pick = tonightsGame(me, them, duo({ runs: [ended] }), presence("online"), 0, "Kavya");
    expect(pick).toEqual({ kind: "this_or_that", reason: "You're both funny." });
  });
  it("still counts an ended game as one you haven't played", () => {
    const ended = { kind: "would_you_rather", status: "completed", ended: true } as unknown as DuoActivityRun;
    const pick = tonightsGame(me, them, duo({ runs: [done, ended], games: played("this_or_that") }), presence("online"), 0, "Kavya");
    expect(pick.kind).toBe("would_you_rather");
  });
  it("falls back to a plain reason when nothing is shared", () => {
    const pick = tonightsGame(null, them, duo(), presence("offline"), 0, "Kavya");
    expect(pick).toEqual({ kind: "this_or_that", reason: "An easy way to start." });
  });
  it("picks an unplayed live-capable game when the partner is here", () => {
    const pick = tonightsGame(me, them, someDone(played("this_or_that")), presence("online"), 0, "Kavya");
    expect(pick.kind).toBe("would_you_rather");
    expect(pick.reason).toBe("Kavya's here, and you haven't played this yet.");
  });
  it("skips turn-only games when the partner is here", () => {
    const d = duo({
      games: played(
        "this_or_that", "would_you_rather", "who_more_likely", "never_have_i_ever",
        "stone_paper_scissors", "name_place_animal_thing",
      ),
    });
    expect(tonightsGame(me, them, d, presence("in_activity"), 0, "Kavya").kind).toBe("book_cricket");
  });
  it("rotates unplayed games by day when the partner is away", () => {
    const d = someDone(played("this_or_that"));
    const picks = [0, 1, 2, 3].map((n) => tonightsGame(me, them, d, presence("offline"), n * DAY, "Kavya"));
    expect(new Set(picks.map((p) => p.kind)).size).toBeGreaterThan(1);
    expect(picks.every((p) => p.kind !== "this_or_that")).toBe(true);
    expect(picks[0]?.reason).toBe("You haven't played this one yet.");
    expect(tonightsGame(me, them, d, presence("offline"), 0, "Kavya")).toEqual(picks[0]);
  });
  it("counts a completed run as played", () => {
    const d = duo({ runs: [done] });
    for (let n = 0; n < 10; n++) {
      expect(tonightsGame(me, them, d, presence("offline"), n * DAY, "Kavya").kind).not.toBe("this_or_that");
    }
  });
  it("still offers something once everything is played", () => {
    const all = played(
      "this_or_that", "would_you_rather", "who_more_likely", "never_have_i_ever", "guess_me", "two_truths",
      "campus_bingo", "stone_paper_scissors", "name_place_animal_thing", "book_cricket",
      "tic_tac_toe", "dots_and_boxes", "drop_four", "petals", "rough_sketch",
      "quiz_battle", "word_battle", "chess", "ludo",
    );
    const pick = tonightsGame(me, them, duo({ games: all }), presence("offline"), 0, "Kavya");
    expect(pick.reason).toBe("Time for another round.");
  });
});
