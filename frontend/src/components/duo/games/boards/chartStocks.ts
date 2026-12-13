/**
 * The chart-paper stocks a This or That card is cut from, a pair a card, taking
 * turns: parrot and lemon, then sky and coral. A game's own paper (DESIGN.md,
 * Colour): only ever on this game's cards and strip.
 */
const CHART_STOCKS = [
  ["bg-stock-parrot", "bg-stock-lemon"],
  ["bg-stock-sky", "bg-stock-coral"],
] as const;

/** The two stocks of the card at `index` in the hand, left half first. */
export const stocksOf = (index: number) => (index % 2 === 0 ? CHART_STOCKS[0] : CHART_STOCKS[1]);
