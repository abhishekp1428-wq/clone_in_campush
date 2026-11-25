import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { gridStep, useRovingFocus } from "./rovingFocus";

describe("gridStep", () => {
  it.each([
    [3, 9, 0, "ArrowRight", 1],
    [3, 9, 2, "ArrowRight", null],
    [3, 9, 1, "ArrowDown", 4],
    [3, 9, 7, "ArrowDown", null],
    [9, 26, 25, "ArrowRight", null],
    [9, 26, 17, "ArrowDown", null],
    [7, 7, 3, "ArrowDown", null],
    [7, 7, 6, "ArrowRight", null],
  ] as const)("steps from %i in a %i-wide grid", (columns, count, index, key, expected) => {
    expect(gridStep(columns, count)(index, key)).toBe(expected);
  });
});

function Grid({ count = 9, columns = 3 }: { count?: number; columns?: number }) {
  const focus = useRovingFocus(count, gridStep(columns, count), 0);
  return (
    <div>
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-label={`Cell ${i}`}
          tabIndex={focus.tabIndex(i)}
          onKeyDown={(event) => focus.onKeyDown(i)(event.nativeEvent)}
          ref={focus.ref(i)}
        />
      ))}
    </div>
  );
}

describe("useRovingFocus", () => {
  it("moves focus and the only tab stop with arrows, but ignores modified arrows", () => {
    render(<Grid />);
    const first = screen.getByRole("button", { name: "Cell 0" });
    const second = screen.getByRole("button", { name: "Cell 1" });
    expect(screen.getAllByRole("button").filter((button) => button.tabIndex === 0)).toEqual([first]);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveFocus();
    expect(second.tabIndex).toBe(0);
    expect(first.tabIndex).toBe(-1);

    const modified = fireEvent.keyDown(second, { key: "ArrowRight", ctrlKey: true });
    expect(modified).toBe(true);
    expect(second).toHaveFocus();
  });

  it("follows focus, and prevents page scrolling at an edge", () => {
    render(<Grid />);
    const fourth = screen.getByRole("button", { name: "Cell 4" });
    fireEvent.click(fourth);
    act(() => fourth.focus());
    expect(fourth.tabIndex).toBe(0);

    const lastRow = screen.getByRole("button", { name: "Cell 7" });
    lastRow.focus();
    const event = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    lastRow.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(lastRow).toHaveFocus();
  });
});
