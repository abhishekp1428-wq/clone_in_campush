import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DeckEmptyState, type DeckEmptyKind } from "./DeckEmptyState";

function show(kind: DeckEmptyKind) {
  const actions = {
    onAdjustFilters: vi.fn(),
    onClearFilters: vi.fn(),
    onComeBackLater: vi.fn(),
    onSetMeUp: vi.fn(),
  };
  render(<DeckEmptyState kind={kind} {...actions} />);
  return actions;
}

describe("Discover with no card to show", () => {
  it.each<DeckEmptyKind>(["exhausted", "none"])(
    "offers no filters when the cards have simply run out (%s): filters aren't why",
    (kind) => {
      const actions = show(kind);
      expect(screen.queryByRole("button", { name: "Adjust filters" })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Come back later" }));
      expect(actions.onComeBackLater).toHaveBeenCalledOnce();
    },
  );

  it.each<DeckEmptyKind>(["exhausted", "none"])(
    "offers Set me up first, above Come back later (%s)",
    (kind) => {
      const actions = show(kind);
      const buttons = screen.getAllByRole("button");
      expect(buttons.map((button) => button.textContent)).toEqual(["Set me up", "Come back later"]);
      // The primary action: rani with aubergine words.
      expect(buttons[0]).toHaveClass("bg-primary", "text-ink");
      fireEvent.click(screen.getByRole("button", { name: "Set me up" }));
      expect(actions.onSetMeUp).toHaveBeenCalledOnce();
      expect(actions.onComeBackLater).not.toHaveBeenCalled();
    },
  );

  it("still offers Adjust filters and Clear filters when the filters are what hide everyone", () => {
    const actions = show("filtered");
    expect(screen.getAllByRole("button")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Set me up" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Adjust filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(actions.onAdjustFilters).toHaveBeenCalledOnce();
    expect(actions.onClearFilters).toHaveBeenCalledOnce();
  });
});
