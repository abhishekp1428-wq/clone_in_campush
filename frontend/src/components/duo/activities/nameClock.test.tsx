import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type ClockSample, dueAt, secondsLeft, serverAhead, useSecondsLeft, useSheetClock } from "./nameClock";
import { TimerBar } from "./TimerBar";

const NOW = Date.parse("2026-11-21T18:00:00Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

/** Moves the clock and runs what's due. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("secondsLeft", () => {
  it("rounds up to whole seconds, between nothing and a minute", () => {
    expect(secondsLeft(NOW + 59_001, NOW)).toBe(60);
    expect(secondsLeft(NOW + 1, NOW)).toBe(1);
    expect(secondsLeft(NOW - 5000, NOW)).toBe(0);
    expect(secondsLeft(NOW + 300_000, NOW)).toBe(60);
    expect(secondsLeft(null, NOW)).toBe(60);
  });
});

describe("dueAt", () => {
  const base = { sheet: "run-1:1", openedAt: NOW - 10_000, sample: null, held: false };

  it("goes by this phone's own measure for the round it opened", () => {
    expect(dueAt({ ...base, sample: { key: "run-1:1", deadline: NOW + 42_000 } })).toBe(NOW + 42_000);
  });

  it("goes by the server's openedAt plus a minute otherwise, ignoring another round's measure", () => {
    expect(dueAt(base)).toBe(NOW + 50_000);
    expect(dueAt({ ...base, sample: { key: "run-1:2", deadline: NOW + 42_000 } })).toBe(NOW + 50_000);
  });

  it("takes off how far the server's clock is known to be ahead", () => {
    expect(dueAt({ ...base, openedAt: NOW + 45_000, ahead: 45_000 })).toBe(NOW + 60_000);
    expect(serverAhead(NOW + 45_000, NOW)).toBe(45_000);
    expect(serverAhead(NOW - 10_000, NOW)).toBe(0);
  });

  it("has no deadline while the open is on its way, or with nothing open", () => {
    expect(dueAt({ ...base, held: true })).toBeNull();
    expect(dueAt({ ...base, sheet: null })).toBeNull();
    expect(dueAt({ ...base, openedAt: null })).toBeNull();
  });
});

describe("useSecondsLeft", () => {
  it("counts down from the clock, and is right at once when the page comes back", async () => {
    const { result } = renderHook(() => useSecondsLeft(NOW + 30_000));
    expect(result.current).toBe(30);
    await wait(1000);
    expect(result.current).toBe(29);
    // The tab was away: no timer ran.
    vi.setSystemTime(NOW + 25_000);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(result.current).toBe(5);
  });

  it("is a full minute with no deadline", () => {
    const { result } = renderHook(() => useSecondsLeft(null));
    expect(result.current).toBe(60);
  });

  it("leaves no timer or listener behind once it's gone", () => {
    const before = vi.getTimerCount();
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = renderHook(() => useSecondsLeft(NOW + 30_000));
    expect(vi.getTimerCount()).toBe(before + 1);
    const listened = add.mock.calls.filter(([type]) => type === "visibilitychange").map(([, fn]) => fn);
    expect(listened).toHaveLength(1);
    unmount();
    expect(vi.getTimerCount()).toBe(before);
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange").map(([, fn]) => fn)).toEqual(listened);
    add.mockRestore();
    remove.mockRestore();
  });
});

describe("TimerBar", () => {
  it("stops listening for the page coming back once it's gone", () => {
    const add = vi.spyOn(document, "addEventListener");
    const remove = vi.spyOn(document, "removeEventListener");
    const { unmount } = render(<TimerBar deadline={NOW + 30_000} seconds={30} reduce={false} />);
    const listened = add.mock.calls.filter(([type]) => type === "visibilitychange").map(([, fn]) => fn);
    expect(listened).toHaveLength(1);
    unmount();
    expect(remove.mock.calls.filter(([type]) => type === "visibilitychange").map(([, fn]) => fn)).toEqual(listened);
    add.mockRestore();
    remove.mockRestore();
  });
});

interface Props {
  sheet: string | null;
  openedAt: number | null;
  sample: ClockSample | null;
  held: boolean;
  busy: boolean;
  onExpire: () => boolean;
}

function clock(over: Partial<Props> = {}) {
  const initialProps: Props = {
    sheet: "run-1:1",
    openedAt: NOW,
    sample: null,
    held: false,
    busy: false,
    onExpire: vi.fn(() => true),
    ...over,
  };
  const hook = renderHook((props: Props) => useSheetClock(props), { initialProps });
  return { ...hook, props: initialProps };
}

describe("useSheetClock", () => {
  it("hands the sheet in once, at zero", async () => {
    const onExpire = vi.fn(() => true);
    const { result } = clock({ onExpire });
    await wait(59_999);
    expect(onExpire).not.toHaveBeenCalled();
    expect(result.current.expired).toBe(false);
    await wait(1);
    expect(result.current.expired).toBe(true);
    expect(onExpire).toHaveBeenCalledOnce();
    await wait(5000);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it("tries again once nothing else is on its way, when the sheet couldn't go at zero", () => {
    const onExpire = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    const { rerender, props } = clock({ openedAt: NOW - 60_000, busy: true, onExpire });
    expect(onExpire).toHaveBeenCalledTimes(1);
    rerender({ ...props, busy: false });
    expect(onExpire).toHaveBeenCalledTimes(2);
    rerender({ ...props, busy: true });
    rerender({ ...props, busy: false });
    expect(onExpire).toHaveBeenCalledTimes(2);
  });

  it("holds while its open is on its way: no deadline, a full minute and no hand-in, then the measure", () => {
    const onExpire = vi.fn(() => true);
    // The server's clock is two minutes behind: its openedAt alone would be long past.
    const { result, rerender, props } = clock({ openedAt: NOW - 120_000, held: true, onExpire });
    expect(result.current).toEqual({ deadline: null, seconds: 60, expired: false, mark: null });
    expect(onExpire).not.toHaveBeenCalled();
    rerender({ ...props, held: false, sample: { key: "run-1:1", deadline: NOW + 59_000 } });
    expect(result.current).toEqual({ deadline: NOW + 59_000, seconds: 59, expired: false, mark: null });
    expect(onExpire).not.toHaveBeenCalled();
  });

  it("takes the server's lead off a reloaded round: 60 at reload, handed in 60 s later, not 105", async () => {
    const onExpire = vi.fn(() => true);
    // Reloaded with the server's clock 45 s ahead: it says the round opened 45 s from now.
    const { result } = clock({ openedAt: NOW + 45_000, onExpire });
    expect(result.current.seconds).toBe(60);
    expect(result.current.deadline).toBe(NOW + 60_000);
    await wait(30_000);
    expect(result.current.seconds).toBe(30);
    await wait(29_999);
    expect(onExpire).not.toHaveBeenCalled();
    await wait(1);
    expect(result.current.expired).toBe(true);
    expect(onExpire).toHaveBeenCalledOnce();
  });

  it("still goes by this phone's own measure when it has one, whatever the server's clock says", () => {
    const { result } = clock({ openedAt: NOW + 45_000, sample: { key: "run-1:1", deadline: NOW + 58_000 } });
    expect(result.current.deadline).toBe(NOW + 58_000);
  });

  it("marks 30 and 10 seconds only when the clock crosses them while you watch", async () => {
    const watched = clock({ openedAt: NOW - 25_000 });
    expect(watched.result.current.mark).toBeNull();
    await wait(5000);
    expect(watched.result.current.mark).toBe("30 seconds left.");
    await wait(20_000);
    expect(watched.result.current.mark).toBe("10 seconds left.");
    watched.unmount();

    vi.setSystemTime(NOW);
    const late = clock({ openedAt: NOW - 35_000 });
    expect(late.result.current.seconds).toBe(25);
    expect(late.result.current.mark).toBeNull();
    await wait(15_000);
    expect(late.result.current.mark).toBe("10 seconds left.");
  });
});

describe("TimerBar", () => {
  const scale = (container: HTMLElement) =>
    Number(/scaleX\(([\d.]+)\)/.exec(container.querySelector<HTMLElement>("[data-timer-bar]")?.style.transform ?? "")?.[1]);

  it("steps under reduced motion, in mor, with the seconds beside it but not live", () => {
    const { container } = render(<TimerBar deadline={NOW + 15_000} seconds={15} reduce />);
    expect(scale(container)).toBeCloseTo(0.25);
    expect(container.querySelector("[data-timer-bar]")).toHaveClass("bg-[hsl(var(--mor))]");
    expect(screen.getByRole("timer")).toHaveTextContent("15 seconds left");
    expect(screen.getByRole("timer")).not.toHaveAttribute("aria-live", "polite");
  });

  it("starts from where the clock stands", () => {
    const { container } = render(<TimerBar deadline={NOW + 30_000} seconds={30} reduce={false} />);
    expect(scale(container)).toBeCloseTo(0.5);
  });

  it("stands full and still while there's no deadline yet", () => {
    const { container } = render(<TimerBar deadline={null} seconds={60} reduce={false} />);
    expect(scale(container)).toBe(1);
    expect(screen.getByRole("timer")).toHaveTextContent("60 seconds left");
  });
});
