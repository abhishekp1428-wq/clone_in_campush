import { describe, expect, it } from "vitest";
import type { GameGroup } from "@/config/games";
import type { BookCricketRun, Duo, DuoPresence, StonePaperScissorsRun, TwoTruthsRun } from "@/types";
import { gameCatalogue, gameState, isGame, openRun } from "./catalogue";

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
  it("moves live-capable games ahead of turn-only ones only when the partner is around", () => {
    // two_truths is turns-only; this_or_that and would_you_rather are live-capable.
    const groups: GameGroup[] = [
      { id: "know", title: "Test", kinds: ["two_truths", "this_or_that", "guess_me", "would_you_rather"] },
    ];
    const kindsAt = (state: DuoPresence["state"]) => gameCatalogue(duo(), presence(state), groups)[0]?.kinds;
    expect(kindsAt("away")).toEqual(["two_truths", "this_or_that", "guess_me", "would_you_rather"]);
    expect(kindsAt("online")).toEqual(["this_or_that", "would_you_rather", "two_truths", "guess_me"]);
    expect(kindsAt("in_activity")).toEqual(kindsAt("online"));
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
    completedAt: null, ended: false, version: 1, moment: null, rounds: [], score: { mine: 0, theirs: 0 }, sealed: null,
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
  it("is the partner's turn when waiting for them: theirs, not the viewer's", () => {
    const d = duo({ runs: [sps({ status: "waitingForPartner", sealed: "stone" })] });
    expect(gameState(d, "stone_paper_scissors", "Kavya")).toEqual({ label: "Kavya's turn", tone: "theirs" });
  });
  it("is your turn when a run is ready to reveal", () => {
    const d = duo({ runs: [sps({ status: "readyToReveal" })] });
    expect(gameState(d, "stone_paper_scissors", "Kavya")).toEqual({ label: "Your turn", tone: "turn" });
  });
  it("shows the length for a finished run of a game that has been played", () => {
    const d = duo({
      runs: [sps({ status: "completed" })],
      games: { stone_paper_scissors: { played: 1, last: null } },
    });
    expect(gameState(d, "stone_paper_scissors", "Kavya")).toEqual({ label: "2 min", tone: "plain" });
  });
  it("is your turn in Book Cricket only when you are batting", () => {
    const cricket = (batting: BookCricketRun["batting"]): BookCricketRun => ({
      id: "c", kind: "book_cricket", status: "inProgress", startedBy: "me", startedAt: 1, updatedAt: 1,
      completedAt: null, ended: false, version: 1, moment: null, batting, innings: [], target: null, winner: null,
    });
    expect(gameState(duo({ runs: [cricket("me")] }), "book_cricket", "Kavya").label).toBe("Your turn");
    expect(gameState(duo({ runs: [cricket("them")] }), "book_cricket", "Kavya").label).toBe("3 min");
  });
  it("is your turn in Two Truths only when they wrote the statements", () => {
    const truths = (author: TwoTruthsRun["author"]): TwoTruthsRun => ({
      id: "t", kind: "two_truths", status: "inProgress", startedBy: author, startedAt: 1, updatedAt: 1,
      completedAt: null, ended: false, version: 1, moment: null, author, statements: null, lieIndex: null, guess: null,
    });
    expect(gameState(duo({ runs: [truths("them")] }), "two_truths", "Kavya").label).toBe("Your turn");
    expect(gameState(duo({ runs: [truths("me")] }), "two_truths", "Kavya").label).toBe("1 min");
  });
  it("shows the length when the open run has no move waiting", () => {
    const d = duo({ runs: [sps({})] });
    expect(gameState(d, "stone_paper_scissors", "Kavya").tone).toBe("plain");
  });
});

describe("isGame", () => {
  it("is true for what the Games screen lists, and false for talk and hang-out", () => {
    expect(isGame("book_cricket")).toBe(true);
    expect(isGame("campus_bingo")).toBe(true);
    expect(isGame("our_questions")).toBe(false);
    expect(isGame("song_swap")).toBe(false);
    expect(isGame("movie_pick")).toBe(false);
  });
});

describe("openRun", () => {
  it("is the run still going, if there is one", () => {
    expect(openRun(duo(), "stone_paper_scissors")).toBeUndefined();
    const going = sps({ status: "waitingForPartner" });
    expect(openRun(duo({ runs: [going] }), "stone_paper_scissors")).toBe(going);
    expect(openRun(duo({ runs: [sps({ status: "completed" })] }), "stone_paper_scissors")).toBeUndefined();
  });
});
