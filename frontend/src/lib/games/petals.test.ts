import { describe, expect, it } from "vitest";
import type { PetalsRun } from "@/types";
import {
  blanksName,
  daisyName,
  giveLabel,
  hintLine,
  keyName,
  offersLabel,
  offerLine,
  petalsFinish,
  petalsGuessLine,
  petalsLeftLine,
  petalsMoment,
  petalsWaitLine,
  pickHeading,
  PICK_DETAIL,
  wordGivenLine,
} from "./petals";

const NOW = Date.parse("2026-11-21T20:00:00Z");

function run(over: Partial<PetalsRun> = {}): PetalsRun {
  return {
    id: "petals-1",
    kind: "petals",
    status: "inProgress",
    startedBy: "me",
    startedAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    setter: "them",
    offers: null,
    word: null,
    hint: "campus slang",
    pattern: ["P", null, null, "X", null],
    guesses: [],
    wrong: 0,
    turn: "me",
    winner: null,
    ...over,
  };
}

describe("Petals words", () => {
  it("counts every petals-left line", () => {
    expect(Array.from({ length: 8 }, (_, wrong) => petalsLeftLine(wrong))).toEqual([
      "All seven petals left",
      "One petal gone, six left",
      "Two petals gone, five left",
      "Three petals gone, four left",
      "Four petals gone, three left",
      "Five petals gone, two left",
      "Six petals gone, one left",
      "No petals left",
    ]);
  });

  it("names the hint from the viewer's side", () => {
    expect(hintLine(run(), "Kavya")).toBe("Kavya picked a word for you · campus slang, 5 letters");
    expect(hintLine(run({ setter: "me", word: "PROXY" }), "Kavya")).toBe(
      "Your word for Kavya · campus slang, 5 letters",
    );
  });

  it("describes an offer, the radio group, and the picking lines", () => {
    expect(offerLine({ word: "PROXY", hint: "campus slang" })).toBe("campus slang · 5 letters");
    expect(offersLabel("Kavya")).toBe("Words for Kavya");
    expect(pickHeading("Kavya")).toBe("Pick a word for Kavya.");
    expect(PICK_DETAIL).toBe("They'll guess it a letter at a time.");
    expect(giveLabel("Kavya")).toBe("Give Kavya this word");
    expect(wordGivenLine("Kavya")).toBe("Kavya picked your word.");
  });

  it("names guessed keys and words", () => {
    expect(keyName("A", { letter: "A", hit: true })).toBe("A, in the word");
    expect(keyName("E", { letter: "E", hit: false })).toBe("E, not in the word");
    expect(keyName("F", undefined)).toBe("F");
    expect(blanksName(["P", "R", null, "X", null])).toBe("P R blank X blank");
  });

  it("words a guess for the guesser and setter", () => {
    expect(petalsGuessLine({ letter: "A", hit: true }, false, 0, "Kavya")).toBe("A is in it.");
    expect(petalsGuessLine({ letter: "E", hit: false }, false, 1, "Kavya")).toBe(
      "No E. Six petals left.",
    );
    expect(petalsGuessLine({ letter: "E", hit: false }, false, 6, "Kavya")).toBe(
      "No E. One petal left.",
    );
    expect(petalsGuessLine({ letter: "E", hit: false }, false, 7, "Kavya")).toBe(
      "No E. No petals left.",
    );
    expect(petalsGuessLine({ letter: "A", hit: true }, true, 0, "Kavya")).toBe(
      "Kavya tried A. It's in your word.",
    );
    expect(petalsGuessLine({ letter: "E", hit: false }, true, 1, "Kavya")).toBe(
      "Kavya tried E. Not in your word.",
    );
  });

  it("splits the truthful live, away, and stepped-away lines", () => {
    expect(petalsWaitLine(run({ setter: "me" }), { partnerName: "Kavya", live: true, left: false })).toEqual({
      heading: "Kavya is guessing…",
      detail: "",
    });
    expect(petalsWaitLine(run({ setter: "me" }), { partnerName: "Kavya", live: false, left: false })).toEqual({
      heading: "Kavya hasn't guessed yet.",
      detail: "They play whenever they're next here.",
    });
    expect(
      petalsWaitLine(run({ setter: "me", guesses: [{ letter: "A", hit: true }] }), {
        partnerName: "Kavya",
        live: false,
        left: false,
      }),
    ).toEqual({ heading: "Kavya guesses whenever they're next here.", detail: "" });
    expect(petalsWaitLine(run(), { partnerName: "Kavya", live: true, left: false })).toEqual({
      heading: "Kavya is picking your word…",
      detail: "",
    });
    expect(petalsWaitLine(run(), { partnerName: "Kavya", live: false, left: false })).toEqual({
      heading: "Kavya hasn't picked your word yet.",
      detail: "",
    });
    expect(petalsWaitLine(run(), { partnerName: "Kavya", live: false, left: true })).toEqual({
      heading: "Kavya stepped away.",
      detail: "The game is saved.",
    });
  });

  it("names the daisy by the petals on it and the ground", () => {
    expect(daisyName(0)).toBe("A daisy with all seven petals");
    expect(daisyName(1)).toBe("A daisy with six petals left and one on the ground");
    expect(daisyName(2)).toBe("A daisy with five petals left and two on the ground");
    expect(daisyName(7)).toBe("A bare daisy, all seven petals on the ground");
  });

  it("uses the server winner and word for each finish", () => {
    const base = run({ status: "completed", completedAt: NOW, word: "PROXY", wrong: 4 });
    expect(petalsFinish(run({ ...base, setter: "them", winner: "me" }), "Kavya")).toEqual({
      heading: "You found it.",
      stubTitle: "You won",
      stubLine: "Petals · 3\u00a0left",
    });
    expect(petalsFinish(run({ ...base, setter: "me", winner: "them" }), "Kavya")).toEqual({
      heading: "Kavya found it.",
      stubTitle: "Kavya won",
      stubLine: "Petals · 3\u00a0left",
    });
    expect(petalsFinish(run({ ...base, setter: "them", wrong: 7, winner: "them" }), "Kavya")).toEqual({
      heading: "The petals ran out.",
      stubTitle: "Kavya won",
      stubLine: "Petals",
    });
    expect(petalsFinish(run({ ...base, setter: "me", wrong: 7, winner: "me" }), "Kavya")).toEqual({
      heading: "Your word held.",
      stubTitle: "You won",
      stubLine: "Petals",
    });
    expect(petalsFinish(run({ ...base, ended: true, winner: null }), "Kavya")).toBeNull();
  });

  it("words the saved moment from the server's winner", () => {
    expect(
      petalsMoment(
        run({ status: "completed", completedAt: NOW, setter: "me", word: "PROXY", wrong: 4, winner: "them" }),
        "Kavya",
      ),
    ).toEqual({ title: "Kavya found PROXY", detail: "3 of 7 petals left" });
    expect(
      petalsMoment(
        run({ status: "completed", completedAt: NOW, word: "PROXY", wrong: 7, winner: "them", guesses: Array.from({ length: 9 }, (_, i) => ({ letter: String.fromCharCode(65 + i), hit: false })) }),
        "Kavya",
      ),
    ).toEqual({ title: "The petals ran out on PROXY", detail: "9 letters tried" });
  });
});
