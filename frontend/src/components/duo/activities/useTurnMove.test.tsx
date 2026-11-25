import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ActivityAnswer, DuoActivityRun, Participant, TurnMove } from "@/types";
import { useSteppedAway, useTurnMove } from "./useTurnMove";

type MoveRun = { id: string; moves: readonly TurnMove[]; turn: Participant | null };
const move: TurnMove = { by: "me", at: 1, madeAt: 10 };
const emptyRun = (id = "run-1", moves: TurnMove[] = [], turn: Participant | null = "me"): MoveRun => ({
  id,
  moves,
  turn,
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("useTurnMove", () => {
  it("does nothing while it is not the viewer's move", async () => {
    const answer = vi.fn(async (_key: string, _value: ActivityAnswer): Promise<DuoActivityRun | null> => null);
    const { result } = renderHook(() => useTurnMove(emptyRun("run-1", [], "them"), answer));
    act(() => result.current.pick(4));
    await act(async () => {
      expect(await result.current.tap(4)).toBe(false);
    });
    expect(result.current.picked).toBeNull();
    expect(answer).not.toHaveBeenCalled();
  });

  it("picks first, then sends the next move key on a second tap", async () => {
    const answer = vi.fn(async (_key: string, _value: ActivityAnswer): Promise<DuoActivityRun | null> => null);
    const { result } = renderHook(() => useTurnMove(emptyRun("run-1", [move, move]), answer));
    await act(async () => {
      expect(await result.current.tap(4)).toBe(false);
    });
    expect(result.current.picked).toBe(4);
    await act(async () => {
      await result.current.tap(4);
    });
    expect(answer).toHaveBeenCalledExactlyOnceWith("m3", { type: "move", at: 4 });
  });

  it("lets another target replace the pick", async () => {
    const answer = vi.fn(async (_key: string, _value: ActivityAnswer): Promise<DuoActivityRun | null> => null);
    const { result } = renderHook(() => useTurnMove(emptyRun(), answer));
    act(() => result.current.pick(4));
    await act(async () => {
      await result.current.tap(0);
    });
    expect(result.current.picked).toBe(0);
    expect(answer).not.toHaveBeenCalled();
  });

  it("sends only once across three quick taps", async () => {
    const pending = deferred<DuoActivityRun | null>();
    const answer = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useTurnMove(emptyRun(), answer));
    await act(async () => {
      void result.current.tap(4);
      const firstSend = result.current.tap(4);
      void result.current.tap(4);
      await Promise.resolve();
      expect(answer).toHaveBeenCalledOnce();
      pending.resolve(null);
      await firstSend;
    });
    expect(answer).toHaveBeenCalledExactlyOnceWith("m1", { type: "move", at: 4 });
  });

  it("sends only once when play is tapped twice before the first request resolves", async () => {
    const pending = deferred<DuoActivityRun | null>();
    const answer = vi.fn(() => pending.promise);
    const { result } = renderHook(() => useTurnMove(emptyRun(), answer));
    act(() => result.current.pick(4));
    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      first = result.current.play();
      second = result.current.play();
      await Promise.resolve();
      pending.resolve(null);
      await Promise.all([first, second]);
    });
    expect(answer).toHaveBeenCalledOnce();
  });

  it("clears a pick when the run or move count changes", () => {
    const answer = vi.fn(async (_key: string, _value: ActivityAnswer): Promise<DuoActivityRun | null> => null);
    const { result, rerender } = renderHook(({ run }: { run: MoveRun }) => useTurnMove(run, answer), {
      initialProps: { run: emptyRun() },
    });
    act(() => result.current.pick(4));
    expect(result.current.picked).toBe(4);
    rerender({ run: emptyRun("run-1", [move]) });
    expect(result.current.picked).toBeNull();
    act(() => result.current.pick(4));
    rerender({ run: emptyRun("run-2") });
    expect(result.current.picked).toBeNull();
  });

  it("reports no latest move on first render and the newest move after a re-read", () => {
    const answer = vi.fn(async (_key: string, _value: ActivityAnswer): Promise<DuoActivityRun | null> => null);
    const { result, rerender } = renderHook(({ run }: { run: MoveRun }) => useTurnMove(run, answer), {
      initialProps: { run: emptyRun() },
    });
    expect(result.current.latest).toBeNull();
    rerender({ run: emptyRun("run-1", [move, { ...move, by: "them", at: 8, madeAt: 20 }]) });
    expect(result.current.latest).toEqual({ by: "them", at: 8, madeAt: 20 });
  });
});

describe("useSteppedAway", () => {
  it("reports when presence moves away and resets on presence or run changes", () => {
    const { result, rerender } = renderHook(
      ({ live, runId }: { live: boolean; runId: string }) => useSteppedAway(live, runId),
      { initialProps: { live: false, runId: "run-1" } },
    );
    rerender({ live: true, runId: "run-1" });
    rerender({ live: false, runId: "run-1" });
    expect(result.current).toBe(true);
    rerender({ live: true, runId: "run-1" });
    expect(result.current).toBe(false);
    rerender({ live: true, runId: "run-2" });
    expect(result.current).toBe(false);
  });
});
