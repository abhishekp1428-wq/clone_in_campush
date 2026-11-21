import { describe, expect, it } from "vitest";
import type { NameFieldResult, NameGameRun, NameRound } from "@/types";
import { fold, isSame, leadLine, npatMoment, npatStarter, roundStarter, sameAnswer, talkLabel, totalsAfter } from "./npat";

describe("fold", () => {
  it("strips accents, lowercases and trims", () => {
    expect(fold("  Café ")).toBe("cafe");
    expect(fold("ÉCOLE")).toBe("ecole");
    expect(fold("Mumbai")).toBe("mumbai");
  });
});

const cell = (mine: string, mineScore: number, theirs: string, theirsScore: number): NameFieldResult => ({
  mine,
  mineScore,
  theirs,
  theirsScore,
});

/** M: three answers each of you wrote alone, and Maggi, which you both wrote. 35 each. */
const M: NameRound = {
  letter: "M",
  fields: {
    name: cell("Meera", 10, "Manav", 10),
    place: cell("Mumbai", 10, "Manali", 10),
    animal: cell("Mongoose", 10, "Monkey", 10),
    thing: cell("Maggi", 5, "maggi", 5),
  },
};

/** K: nothing the same. You 40, Kavya 20. */
const K: NameRound = {
  letter: "K",
  fields: {
    name: cell("Kabir", 10, "", 0),
    place: cell("Kochi", 10, "Kerala", 10),
    animal: cell("Koala", 10, "Kangaroo", 10),
    thing: cell("Kite", 10, "Ball", 0),
  },
};

/** S: you both wrote Sita, and both wrote "Ball", which doesn't start with S. You 25, Kavya 25. */
const S: NameRound = {
  letter: "S",
  fields: {
    name: cell("Sita", 5, "Sita", 5),
    place: cell("Ball", 0, "Ball", 0),
    animal: cell("Snake", 10, "Swan", 10),
    thing: cell("Spoon", 10, "Sofa", 10),
  },
};

function game(over: Partial<NameGameRun> = {}): NameGameRun {
  return {
    id: "run-1",
    kind: "name_place_animal_thing",
    status: "completed",
    startedBy: "me",
    startedAt: 1,
    updatedAt: 2,
    completedAt: 2,
    ended: false,
    version: 9,
    moment: null,
    rounds: [],
    sealed: [],
    partnerAnswered: [],
    openRound: null,
    openLetter: null,
    openedAt: null,
    totals: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

describe("isSame", () => {
  it("is a field the server scored 5 for both of you", () => {
    expect(isSame(cell("Maggi", 5, "maggi", 5))).toBe(true);
    expect(isSame(cell("Kite", 10, "Kettle", 10))).toBe(false);
    expect(isSame(cell("Ball", 0, "Ball", 0))).toBe(false);
  });
});

describe("sameAnswer", () => {
  it("is the row the server scored 5 for both of you, in your words", () => {
    expect(sameAnswer(M)).toEqual({ field: "thing", answer: "Maggi" });
  });
  it("is the first such row, top to bottom", () => {
    expect(sameAnswer(S)).toEqual({ field: "name", answer: "Sita" });
  });
  it("is nothing when no row scored 5 each, even when the words match", () => {
    expect(sameAnswer(K)).toBeNull();
    const wrongLetter: NameRound = { ...S, fields: { ...S.fields, name: cell("Sita", 10, "Sam", 10) } };
    // Both wrote Ball, but it scored 0: not the same answer, as far as the game goes.
    expect(sameAnswer(wrongLetter)).toBeNull();
  });
});

describe("leadLine", () => {
  it("says it's level, or who's ahead and by how much", () => {
    expect(leadLine({ mine: 35, theirs: 35 }, "Kavya")).toBe("Level.");
    expect(leadLine({ mine: 40, theirs: 35 }, "Kavya")).toBe("You're ahead by 5.");
    expect(leadLine({ mine: 20, theirs: 40 }, "Kavya")).toBe("Kavya's ahead by 20.");
  });
});

describe("totalsAfter", () => {
  it("takes the server's totals for the latest round", () => {
    const run = game({ rounds: [M, K], totals: { mine: 75, theirs: 55 } });
    expect(totalsAfter(run, 2)).toEqual({ mine: 75, theirs: 55 });
  });
  it("adds up the server's points for an earlier round", () => {
    const run = game({ rounds: [M, K, S], totals: { mine: 100, theirs: 80 } });
    expect(totalsAfter(run, 1)).toEqual({ mine: 35, theirs: 35 });
    expect(totalsAfter(run, 2)).toEqual({ mine: 75, theirs: 55 });
  });
});

describe("talkLabel", () => {
  it("names a thing or an animal with 'the', and a name or a place without", () => {
    expect(talkLabel({ field: "thing", answer: "Maggi" })).toBe("Talk about the Maggi");
    expect(talkLabel({ field: "animal", answer: "Monkey" })).toBe("Talk about the Monkey");
    expect(talkLabel({ field: "name", answer: "Meera" })).toBe("Talk about Meera");
    expect(talkLabel({ field: "place", answer: "Mumbai" })).toBe("Talk about Mumbai");
  });
});

describe("starters", () => {
  it("suggests an opener about the answer you both wrote", () => {
    expect(roundStarter(M)).toEqual({
      context: "You both wrote Maggi for M.",
      text: "We both wrote Maggi. What made you think of it?",
    });
    expect(roundStarter(K)).toBeNull();
  });
  it("suggests one for a game with a same answer in any round, and none otherwise", () => {
    expect(npatStarter(game({ rounds: [K, M, S] }))).toEqual(roundStarter(M));
    expect(npatStarter(game({ rounds: [K] }))).toBeNull();
    expect(npatStarter(game())).toBeNull();
  });
});

describe("npatMoment", () => {
  it("says you took it, your number first, and the letters you played", () => {
    const run = game({ rounds: [M, K, S], totals: { mine: 100, theirs: 80 }, winner: "me" });
    expect(npatMoment(run, "Kavya")).toEqual({ title: "You took it, 100 to 80", detail: "Letters M, K and S" });
  });
  it("says Kavya took it, her number first", () => {
    const run = game({ rounds: [M, K, S], totals: { mine: 55, theirs: 70 }, winner: "them" });
    expect(npatMoment(run, "Kavya")).toEqual({ title: "Kavya took it, 70 to 55", detail: "Letters M, K and S" });
  });
  it("calls level at the end a draw", () => {
    const run = game({ rounds: [M, K, S], totals: { mine: 60, theirs: 60 }, winner: "draw" });
    expect(npatMoment(run, "Kavya")).toEqual({ title: "A draw, 60 to 60", detail: "Letters M, K and S" });
  });
  it("claims no result for a game nobody won", () => {
    const run = game({ rounds: [M], totals: { mine: 35, theirs: 35 }, winner: null });
    expect(npatMoment(run, "Kavya")).toEqual({
      title: "You played Name Place Animal Thing together.",
      detail: "Played together",
    });
  });
});
