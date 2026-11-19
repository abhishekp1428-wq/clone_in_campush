import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StampCountdown } from "./StampCountdown";

describe("StampCountdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts 3, 2, 1 at its own pace, then says it's done", () => {
    const onDone = vi.fn();
    render(<StampCountdown onDone={onDone} stepMs={700} label="Starting the check" />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("Starting the check")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText("2")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(700));
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(700));
    act(() => vi.advanceTimersByTime(0));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("never finishes once it has gone (a cancelled countdown)", () => {
    const onDone = vi.fn();
    const { unmount } = render(<StampCountdown onDone={onDone} stepMs={700} label="x" />);
    act(() => vi.advanceTimersByTime(1000));
    unmount();
    act(() => vi.advanceTimersByTime(5000));
    expect(onDone).not.toHaveBeenCalled();
  });
});
