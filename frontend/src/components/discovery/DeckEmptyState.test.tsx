import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DeckEmptyState, type DeckEmptyKind } from "./DeckEmptyState";

function show(kind: DeckEmptyKind) {
  const actions = { onAdjustFilters: vi.fn(), onClearFilters: vi.fn(), onComeBackLater: vi.fn() };
  render(<DeckEmptyState kind={kind} {...actions} />);
  return actions;
}

describe("Discover with no card to show", () => {
  it.each<DeckEmptyKind>(["exhausted", "none"])(
    "offers no filters when the cards have simply run out (%s): filters aren't why",
    (kind) => {
      const actions = show(kind);
      expect(screen.queryByRole("button", { name: "Adjust filters" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("button")).toHaveLength(1);
      fireEvent.click(screen.getByRole("button", { name: "Come back later" }));
      expect(actions.onComeBackLater).toHaveBeenCalledOnce();
    },
  );

  it("still offers Adjust filters and Clear filters when the filters are what hide everyone", () => {
    const actions = show("filtered");
    fireEvent.click(screen.getByRole("button", { name: "Adjust filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(actions.onAdjustFilters).toHaveBeenCalledOnce();
    expect(actions.onClearFilters).toHaveBeenCalledOnce();
  });
});
