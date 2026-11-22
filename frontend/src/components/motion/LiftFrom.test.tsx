import { renderHook } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as LiftModule from "./LiftFrom";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => false,
}));

/** An element laid out at `box`, which can play an animation (jsdom can't). */
function laidOut(box: { x: number; y: number; w: number; h: number }): HTMLElement {
  const el = document.createElement("div");
  el.getBoundingClientRect = () => ({ left: box.x, top: box.y, width: box.w, height: box.h }) as DOMRect;
  el.animate = vi.fn(
    () => ({ cancel: vi.fn(), startTime: 0, onfinish: null, finished: Promise.resolve() }) as unknown as Animation,
  );
  return el;
}

// The Lift keeps its one capture for the whole app (one finger, one tap): each test gets a fresh one.
let useLift: typeof LiftModule.useLift;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  ({ useLift } = await import("./LiftFrom"));
});
afterEach(() => vi.useRealTimers());

describe("the Lift", () => {
  it("says it's flying while a drawing lifts in from its row, so a cover needn't ask the element", () => {
    const { result } = renderHook(() => useLift());
    const lift = result.current;
    expect(lift.flying()).toBe(false);
    lift.capture(laidOut({ x: 20, y: 560, w: 58, h: 58 }));
    lift.ref(laidOut({ x: 105, y: 81, w: 150, h: 150 }));
    expect(lift.flying()).toBe(true);
    lift.rest();
    expect(lift.flying()).toBe(false);
  });

  it("isn't flying for a cover that just appears (no row was tapped)", () => {
    const { result } = renderHook(() => useLift());
    result.current.ref(laidOut({ x: 105, y: 81, w: 150, h: 150 }));
    expect(result.current.flying()).toBe(false);
  });
});
