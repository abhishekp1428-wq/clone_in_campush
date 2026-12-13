// The question decks of the four games that deal from one: This or That, Would
// You Rather, Who's More Likely and Never Have I Ever. They are about 250 kB of
// words, so each is a file of its own (decks/*.json, the same cards the server
// reads from its content.json: a backend test joins them and compares) that
// arrives the first time something needs its words, and never with the app's
// first download.
//
// Runs and moments in the app's state hold question ids. A screen that draws
// words loads the deck for its game first (`useDeck`), and state that words a
// finished game (its Kept moment, its starter) is only given the run once its
// deck is in (`loadDecks`); everything else looks words up with `loadedDeck`.
// The small constants the whole app uses (rounds, limits, the hangout steps)
// stay in duoActivities.ts.

/** A side of a two-option card. */
export interface ThisOrThatOption {
  label: string;
  /** Mid-sentence form when lower-casing the label reads badly ("planning everything"). */
  phrase?: string;
  /** The editors expect clearly under a third of students to pick it (never both options). */
  rare?: boolean;
  /** Opener suggested when both people pick this option. */
  starter: string;
}

// A card's theme, tone and act, a tiebreak or plannable flag: no screen reads them
// yet (the server deals by them and refuses these same files for a value it doesn't
// know, content.py), so they're typed as the JSON has them and not checked at start.

/** A two-option question: This or That and Would You Rather share the shape. */
export interface ChoiceQuestion {
  id: string;
  prompt: string;
  /** What the card is about, so the cards of one game differ. */
  theme: string;
  /** This or That only: a card that splits people about in half, dealt last. */
  tiebreak: boolean;
  options: readonly [ThisOrThatOption, ThisOrThatOption];
}

/** Who's More Likely: each of you points at yourself or the other. */
export interface LikelyQuestion {
  id: string;
  /** The rest of "Who's more likely to …": lower case, no full stop. */
  prompt: string;
  /** "teasing" (affectionate ribbing), "chaotic" (campus chaos) or "sweet" (a compliment in disguise). */
  tone: string;
  /** Opener suggested after the reveal. */
  starter: string;
}

/** Never Have I Ever: each of you says whether you have. */
export interface NeverStatement {
  id: string;
  /** The rest of "Never have I ever …": lower case, no full stop. */
  text: string;
  /** 1: campus and silly. 2: personal, funny, a little revealing. */
  act: number;
  /** Something two people could do together ("Neither of you has? Want to?"). */
  plannable?: boolean;
  /** Opener suggested after the reveal. */
  starter: string;
}

function choiceQuestions(
  questions: readonly {
    id: string;
    prompt: string;
    theme: string;
    tiebreak?: boolean;
    options: readonly ThisOrThatOption[];
  }[],
): ChoiceQuestion[] {
  return questions.map(({ id, prompt, theme, tiebreak = false, options: [first, second, ...rest] }) => {
    if (!first || !second || rest.length > 0) throw new Error(`${id} needs exactly two options`);
    return { id, prompt, theme, tiebreak, options: [first, second] };
  });
}

/** What each game's deck is once loaded. */
interface Decks {
  this_or_that: readonly ChoiceQuestion[];
  would_you_rather: readonly ChoiceQuestion[];
  who_more_likely: readonly LikelyQuestion[];
  never_have_i_ever: readonly NeverStatement[];
}

export type DeckKind = keyof Decks;

const listeners = new Set<() => void>();

/** A deck fetched once: remembered when it arrives, forgotten when it fails so a retry asks again. */
function lazy<Deck>(fetchDeck: () => Promise<Deck>) {
  let loaded: Deck | undefined;
  let pending: Promise<Deck> | undefined;
  return {
    peek: (): Deck | undefined => loaded,
    load(): Promise<Deck> {
      if (loaded !== undefined) return Promise.resolve(loaded);
      pending ??= fetchDeck().then(
        (deck) => {
          loaded = deck;
          for (const listener of [...listeners]) listener();
          return deck;
        },
        (error: unknown) => {
          pending = undefined;
          throw error;
        },
      );
      return pending;
    },
  };
}

const DECKS: { [Kind in DeckKind]: ReturnType<typeof lazy<Decks[Kind]>> } = {
  this_or_that: lazy(() => import("./decks/thisOrThat.json").then(({ default: cards }) => choiceQuestions(cards))),
  would_you_rather: lazy(() =>
    import("./decks/wouldYouRather.json").then(({ default: cards }) => choiceQuestions(cards)),
  ),
  who_more_likely: lazy(() => import("./decks/whoMoreLikely.json").then(({ default: cards }) => cards)),
  never_have_i_ever: lazy(() => import("./decks/neverHaveIEver.json").then(({ default: cards }) => cards)),
};

/** The game's deck kind, or null for a game that has none (or an After dark pack, whose cards come with its run). */
export function deckOf(activity: string): DeckKind | null {
  return activity === "this_or_that" ||
    activity === "would_you_rather" ||
    activity === "who_more_likely" ||
    activity === "never_have_i_ever"
    ? activity
    : null;
}

/** The deck, fetching it if this is the first time anything asked. Rejects when it can't be fetched; asking again retries. */
export function loadDeck<Kind extends DeckKind>(kind: Kind): Promise<Decks[Kind]> {
  return DECKS[kind].load();
}

/** The deck if it has arrived, else undefined: for words looked up where a screen has already loaded it. */
export function loadedDeck<Kind extends DeckKind>(kind: Kind): Decks[Kind] | undefined {
  return DECKS[kind].peek();
}

/** Whether the words of this game can be looked up: it has no deck, or its deck is in. */
export function wordsReady(activity: string): boolean {
  const kind = deckOf(activity);
  return kind === null || loadedDeck(kind) !== undefined;
}

/**
 * The decks the given games deal from, loaded; null when there is nothing to
 * wait for (none of them has a deck, or its deck is in already), so a caller
 * with the words in hand carries on at once.
 */
export function loadDecks(activities: Iterable<string>): Promise<void> | null {
  const missing = new Set<DeckKind>();
  for (const activity of activities) {
    const kind = deckOf(activity);
    if (kind !== null && !wordsReady(activity)) missing.add(kind);
  }
  return missing.size === 0 ? null : Promise.all([...missing].map((kind) => loadDeck(kind))).then(() => undefined);
}

/** Tells `listener` whenever a deck arrives (for `useSyncExternalStore`). */
export function onDeckLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
