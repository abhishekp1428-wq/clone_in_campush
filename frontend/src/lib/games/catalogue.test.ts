import { describe, expect, it } from "vitest";
import type { Duo, DuoPresence, StonePaperScissorsRun } from "@/types";
import { gameCatalogue, gameState } from "./catalogue";

function duo(over: Partial<Duo> = {}): Duo {
  return { runs: [], games: {}, ...over } as unknown as Duo;
}
const presence = (state: DuoPresence["state"]): DuoPresence => ({ state, room: null, activity: null });

describe("gameCatalogue", () => {
  it("keeps the config's groups and only available games", () => {
    const groups = gameCatalogue(duo(), presence("offline"));
    expect(groups.map((g) => g.group.id)).toEqual(["know", "play"]);
    expect(groups[1]?.kinds).toEqual(["stone_paper_scissors", "name_place_animal_thing", "book_cricket"]);
  });
  it("leaves the order alone when the partner isn't around", () => {
    const know = gameCatalogue(duo(), presence("away"))[0]?.kinds ?? [];
    expect(know[0]).toBe("this_or_that");
    expect(know).toEqual([
      "this_or_that", "would_you_rather", "who_more_likely", "never_have_i_ever", "guess_me", "two_truths", "campus_bingo",
    ]);
  });
  it("puts live-capable games first when the partner is online", () => {
    for (const state of ["online", "in_activity"] as const) {
      const know = gameCatalogue(duo(), presence(state))[0]?.kinds ?? [];
      expect(know.slice(0, 4)).toEqual(["this_or_that", "would_you_rather", "who_more_likely", "never_have_i_ever"]);
      expect(know.slice(4)).toEqual(["guess_me", "two_truths", "campus_bingo"]);
    }
  });
});

function sps(over: Partial<StonePaperScissorsRun>): StonePaperScissorsRun {
  return {
    id: "r", kind: "stone_paper_scissors", status: "inProgress", startedBy: "me", startedAt: 1, updatedAt: 1,
    completedAt: null, version: 1, moment: null, rounds: [], score: { mine: 0, theirs: 0 }, sealed: null,
    partnerThrew: false, winner: null, ...over,
  };
}

describe("gameState", () => {
  it("is New for a game never played", () => {
    expect(gameState(duo(), "book_cricket", "Kavya")).toEqual({ label: "New", tone: "new" });
  });
  it("shows the length once played and nothing is open", () => {
    const d = duo({ games: { book_cricket: { played: 2, last: null } } });
    expect(gameState(d, "book_cricket", "Kavya")).toEqual({ label: "3 min", tone: "plain" });
  });
  it("is your turn when the partner has thrown", () => {
    const d = duo({ runs: [sps({ partnerThrew: true })] });
    expect(gameState(d, "stone_paper_scissors", "Kavya")).toEqual({ label: "Your turn", tone: "turn" });
  });
  it("is the partner's turn when waiting for them", () => {
    const d = duo({ runs: [sps({ status: "waitingForPartner", sealed: "stone" })] });
    expect(gameState(d, "stone_paper_scissors", "Kavya")).toEqual({ label: "Kavya's turn", tone: "turn" });
  });
  it("shows the length when the open run has no move waiting", () => {
    const d = duo({ runs: [sps({})] });
    expect(gameState(d, "stone_paper_scissors", "Kavya").tone).toBe("plain");
  });
});
