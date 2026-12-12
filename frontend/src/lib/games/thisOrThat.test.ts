import { describe, expect, it } from "vitest";
import { loadDeck, type ThisOrThatOption } from "@/data/decks";
import type { Choice } from "@/types";
import { headline, type HeadlineRow } from "./thisOrThat";

const THIS_OR_THAT_QUESTIONS = await loadDeck("this_or_that");

const chai: ThisOrThatOption = { label: "Late-night chai", starter: "Which chai spot is your favourite?", rare: true };
const coffee: ThisOrThatOption = { label: "Morning coffee", starter: "Black, or with milk and sugar?" };
const series: ThisOrThatOption = { label: "Series", starter: "What series should I start next?" };
const movies: ThisOrThatOption = { label: "Movies", starter: "Which movie would you happily watch again tonight?" };
const plan: ThisOrThatOption = { label: "Plan everything", phrase: "planning everything", starter: "What's on this week's list?" };
const flow: ThisOrThatOption = { label: "Go with the flow", phrase: "going with the flow", starter: "Most spontaneous thing?" };

function row(
  options: readonly [ThisOrThatOption, ThisOrThatOption],
  mine: Choice,
  theirs: Choice,
  flags: { mineFlag?: boolean; theirsFlag?: boolean } = {},
): HeadlineRow {
  return { options, mine, theirs, mineFlag: flags.mineFlag ?? false, theirsFlag: flags.theirsFlag ?? false };
}

describe("the headline of a This or That hand", () => {
  it("leads with their flag on a card you split on, in their words", () => {
    const rows = [
      row([chai, coffee], 0, 0),
      row([movies, series], 0, 1, { theirsFlag: true }),
      row([plan, flow], 1, 0, { mineFlag: true }),
    ];
    expect(headline(rows, "Kavya")).toEqual({
      line: "Kavya will die on the hill of series.",
      kept: "Kavya will die on the hill of series.",
      starter: { context: "Kavya will die on the hill of series.", text: "What series should I start next?" },
    });
  });

  it("speaks of them, not to you, on every card in the deck", () => {
    const lines = THIS_OR_THAT_QUESTIONS.flatMap(({ options }) =>
      ([0, 1] as const).map((side) => headline([row(options, side === 0 ? 1 : 0, side, { theirsFlag: true })], "Kavya")?.line),
    );
    expect(lines.filter((line) => /\byou(r|rself)?\b/.test(line ?? ""))).toEqual([]);
    expect(lines).toContain("Kavya will die on the hill of their own notes.");
    expect(lines).toContain("Kavya will die on the hill of keeping to themselves.");
  });

  it("then your flag on a split, with the phrase it reads as mid-sentence", () => {
    const rows = [row([chai, coffee], 0, 0), row([plan, flow], 0, 1, { mineFlag: true })];
    expect(headline(rows, "Kavya")?.line).toBe("You'll die on the hill of planning everything.");
    expect(headline(rows, "Kavya")?.starter.text).toBe("What's on this week's list?");
  });

  it("passes over a flag on a pick you share", () => {
    const rows = [row([movies, series], 1, 1, { mineFlag: true, theirsFlag: true })];
    expect(headline(rows, "Kavya")?.line).toBe("You both picked series.");
  });

  it("puts a rare side you both picked over any other you share", () => {
    const rows = [row([movies, series], 0, 0), row([chai, coffee], 0, 0)];
    expect(headline(rows, "Kavya")).toEqual({
      line: "You both picked late-night chai over morning coffee. Not everyone does.",
      kept: "You both picked late-night chai over morning coffee.",
      starter: {
        context: "You both picked late-night chai over morning coffee. Not everyone does.",
        text: "Which chai spot is your favourite?",
      },
    });
  });

  it("says so for each side the editors marked rare, never for its other side", () => {
    const rare = THIS_OR_THAT_QUESTIONS.filter(({ options }) => options.some((option) => option.rare));
    expect(rare.length).toBeGreaterThan(10);
    for (const { id, options } of rare) {
      const side: Choice = options[0].rare ? 0 : 1;
      expect(headline([row(options, side, side)], "Kavya")?.line, id).toMatch(/^You both picked .+ over .+\. Not everyone does\.$/);
      const common: Choice = side === 0 ? 1 : 0;
      expect(headline([row(options, common, common)], "Kavya")?.line, id).not.toMatch(/Not everyone/);
    }
  });

  it("names the first side you share when none is rare", () => {
    const rows = [row([chai, coffee], 0, 1), row([plan, flow], 1, 1), row([movies, series], 0, 0)];
    expect(headline(rows, "Kavya")?.line).toBe("You both picked going with the flow.");
    expect(headline(rows, "Kavya")?.starter.text).toBe("Most spontaneous thing?");
  });

  it("calls ten splits a conversation, never a score, and asks for their case", () => {
    const rows = Array.from({ length: 10 }, () => row([movies, series], 0, 1));
    expect(headline(rows, "Kavya")).toEqual({
      line: "Different sides on all ten. Plenty to talk about.",
      kept: "Different sides on all ten.",
      starter: { context: "Different sides on all ten. Plenty to talk about.", text: "Make your case for series." },
    });
    expect(headline(rows.slice(0, 5), "Kavya")?.line).toBe("Different sides on every one. Plenty to talk about.");
  });

  it("keeps one sentence of it, for a moment's title and a stub", () => {
    const rare = [row([chai, coffee], 0, 0)];
    const split = Array.from({ length: 10 }, () => row([movies, series], 0, 1));
    const plain = [row([movies, series], 1, 1)];
    expect([rare, split, plain].map((rows) => headline(rows, "Kavya")?.kept)).toEqual([
      "You both picked late-night chai over morning coffee.",
      "Different sides on all ten.",
      "You both picked series.",
    ]);
    // Every card of the deck: a kept line is a whole sentence of the line, never two.
    for (const { id, options } of THIS_OR_THAT_QUESTIONS) {
      for (const side of [0, 1] as const) {
        const { line, kept } = headline([row(options, side, side)], "Kavya") ?? { line: "", kept: "" };
        expect(kept, id).not.toMatch(/\. /);
        expect(line.startsWith(kept), id).toBe(true);
      }
    }
  });

  it("has nothing to say about a hand with no cards", () => {
    expect(headline([], "Kavya")).toBeNull();
  });
});
