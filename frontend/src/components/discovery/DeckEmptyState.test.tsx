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
    "offers only Come back later when the cards have simply run out (%s)",
    (kind) => {
      const actions = show(kind);
      // Filters aren't why, and Set me up picks from these same people, so it
      // could only ever answer "nobody new fits". The header still has it.
      expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
        "Come back later",
      ]);
      fireEvent.click(screen.getByRole("button", { name: "Come back later" }));
      expect(actions.onComeBackLater).toHaveBeenCalledOnce();
    },
  );

  it("offers Adjust filters, Clear filters, then Set me up when the filters hide everyone", () => {
    const actions = show("filtered");
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Adjust filters",
      "Clear filters",
      "Set me up",
    ]);
    // Set me up ignores filters, so it can find someone here: a secondary
    // action, not the lead.
    expect(buttons[2]).not.toHaveClass("bg-primary");
    expect(buttons[2]).not.toHaveClass("bg-foreground");
    fireEvent.click(screen.getByRole("button", { name: "Adjust filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Set me up" }));
    expect(actions.onAdjustFilters).toHaveBeenCalledOnce();
    expect(actions.onClearFilters).toHaveBeenCalledOnce();
    expect(actions.onSetMeUp).toHaveBeenCalledOnce();
  });
});
