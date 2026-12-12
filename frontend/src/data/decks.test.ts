import { beforeEach, describe, expect, it, vi } from "vitest";

/** The decks module as the app first starts it: nothing fetched yet. */
async function freshDecks() {
  vi.resetModules();
  return import("./decks");
}

beforeEach(() => vi.doUnmock("./decks/thisOrThat.json"));

describe("the question decks", () => {
  it("are not in until something asks for them", async () => {
    const decks = await freshDecks();
    expect(decks.loadedDeck("this_or_that")).toBeUndefined();
    expect(decks.wordsReady("this_or_that")).toBe(false);
    expect(decks.wordsReady("who_more_likely")).toBe(false);
  });

  it("arrive once, with each card's theme, tone and act narrowed", async () => {
    const decks = await freshDecks();
    const cards = await decks.loadDeck("this_or_that");
    expect(cards).toHaveLength(240);
    expect(cards.filter((card) => card.tiebreak)).toHaveLength(25);
    expect(cards.find((card) => card.id === "tt-sun")).toMatchObject({ theme: "habits", tiebreak: false });
    expect(await decks.loadDeck("this_or_that")).toBe(cards);
    expect(decks.loadedDeck("this_or_that")).toBe(cards);

    const wyr = await decks.loadDeck("would_you_rather");
    expect(wyr).toHaveLength(150);
    const likely = await decks.loadDeck("who_more_likely");
    expect(likely.find((card) => card.id === "wml-proxy-attendance")?.tone).toBe("chaotic");
    const never = await decks.loadDeck("never_have_i_ever");
    expect(never.find((card) => card.id === "nhie-bunked-lab-film")?.act).toBe(2);
  });

  it("are asked for once however many ask at the same time", async () => {
    const decks = await freshDecks();
    const [first, second] = await Promise.all([decks.loadDeck("who_more_likely"), decks.loadDeck("who_more_likely")]);
    expect(first).toBe(second);
  });

  it("are not remembered when they fail to arrive, so asking again fetches them", async () => {
    let tries = 0;
    vi.doMock("./decks/thisOrThat.json", async () => {
      tries += 1;
      if (tries === 1) throw new Error("offline");
      return { default: [] };
    });
    const decks = await freshDecks();
    await expect(decks.loadDeck("this_or_that")).rejects.toThrow();
    expect(decks.wordsReady("this_or_that")).toBe(false);
    await expect(decks.loadDeck("this_or_that")).resolves.toEqual([]);
    expect(tries).toBe(2);
    expect(decks.wordsReady("this_or_that")).toBe(true);
  });

  it("tell a listener when one arrives", async () => {
    const decks = await freshDecks();
    const heard = vi.fn();
    const stop = decks.onDeckLoaded(heard);
    await decks.loadDeck("never_have_i_ever");
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await decks.loadDeck("who_more_likely");
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe("what a game's words wait for", () => {
  it("is nothing for a game that has no deck, or an After dark pack, whose cards come with its run", async () => {
    const decks = await freshDecks();
    for (const activity of [
      "our_questions",
      "tic_tac_toe",
      "who_more_likely_after_dark",
      "never_have_i_ever_after_dark",
      "not_a_game",
    ]) {
      expect(decks.deckOf(activity), activity).toBeNull();
      expect(decks.wordsReady(activity), activity).toBe(true);
    }
    expect(decks.loadDecks(["our_questions", "who_more_likely_after_dark"])).toBeNull();
  });

  it("is each deck once, and nothing when they're in", async () => {
    const decks = await freshDecks();
    const waiting = decks.loadDecks(["this_or_that", "would_you_rather", "this_or_that", "tic_tac_toe"]);
    expect(waiting).toBeInstanceOf(Promise);
    expect(decks.wordsReady("this_or_that")).toBe(false);
    await waiting;
    expect(decks.wordsReady("this_or_that")).toBe(true);
    expect(decks.wordsReady("would_you_rather")).toBe(true);
    expect(decks.wordsReady("never_have_i_ever")).toBe(false);
    expect(decks.loadDecks(["this_or_that", "would_you_rather"])).toBeNull();
  });
});
