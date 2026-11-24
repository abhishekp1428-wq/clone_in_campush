import { renderHook } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
  vi.resetModules();
  ({ useLift } = await import("./LiftFrom"));
});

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

  describe("when a late scroll arrives (a busy main thread hears it after the compositor has flown)", () => {
    const ROW = { x: 20, y: 428, w: 58, h: 58 };
    const COVER = { x: 131, y: 97, w: 150, h: 150 };
    /** The row's place, as the transform the cover is drawn with there. */
    const FROM_ROW = "translate(-111px, 331px) scale(0.38667, 0.38667)";

    let now = 0;
    beforeEach(() => {
      now = 1000;
      vi.spyOn(performance, "now").mockImplementation(() => now);
    });

    /** A cover drawing in a frame whose box `frame()` says, whose animations the browser hasn't started yet. */
    function pending(frame: () => { x: number; y: number }, startTime: number | null = null) {
      const parent = document.createElement("div");
      parent.getBoundingClientRect = () => ({ left: frame().x, top: frame().y, width: 371, height: 196 }) as DOMRect;
      const el = document.createElement("div");
      parent.append(el);
      el.getBoundingClientRect = () => ({ left: COVER.x, top: COVER.y, width: COVER.w, height: COVER.h }) as DOMRect;
      const animate = vi.fn(
        (keyframes: Keyframe[]) =>
          ({ cancel: vi.fn(), startTime, onfinish: null, keyframes, finished: Promise.resolve() }) as unknown as Animation,
      );
      el.animate = animate;
      return { el, animate };
    }
    const firstFrame = (animate: ReturnType<typeof pending>["animate"], call: number) =>
      (animate.mock.calls[call]?.[0] as Keyframe[])[0]?.transform;

    it("doesn't fly it again from the row once it has landed, though the start time never came", () => {
      const { result } = renderHook(() => useLift());
      const lift = result.current;
      const { el, animate } = pending(() => ({ x: 20, y: 0 }));
      lift.capture(laidOut(ROW));
      lift.ref(el);
      expect(firstFrame(animate, 0)).toBe(FROM_ROW);

      now += 900; // the 510ms lift is long down, and the scroll from the page change only now dispatched
      window.dispatchEvent(new Event("scroll"));
      expect(animate).toHaveBeenCalledTimes(1);
      expect(lift.flying()).toBe(false);
    });

    it("ignores a scroll that didn't move it (the page was already at the top), which on a busy thread would replay it", () => {
      const { result } = renderHook(() => useLift());
      const lift = result.current;
      const { el, animate } = pending(() => ({ x: 20, y: 0 }));
      lift.capture(laidOut(ROW));
      lift.ref(el);
      now += 7; // the page change's scroll event, dispatched just after the lift started
      window.dispatchEvent(new Event("scroll"));
      expect(animate).toHaveBeenCalledTimes(1);
      expect(lift.flying()).toBe(true);
    });

    it("carries on from where it has got to, not from the row, when a scroll moves it before the start time is heard", () => {
      const { result } = renderHook(() => useLift());
      const lift = result.current;
      let frameY = 0;
      const { el, animate } = pending(() => ({ x: 20, y: frameY }));
      lift.capture(laidOut(ROW));
      lift.ref(el);
      now += 200;
      frameY = -40; // the page moved under it
      window.dispatchEvent(new Event("scroll"));
      expect(animate).toHaveBeenCalledTimes(2);
      expect(firstFrame(animate, 1)).not.toBe(FROM_ROW);
      expect(lift.flying()).toBe(true);
    });

    describe("once the browser has given it a start time", () => {
      it("lands it, rather than flying it again, when a scroll that moved it arrives after it's down", () => {
        const { result } = renderHook(() => useLift());
        const lift = result.current;
        let frameY = 0;
        const { el, animate } = pending(() => ({ x: 20, y: frameY }), 1000);
        lift.capture(laidOut(ROW));
        lift.ref(el);
        now += 900;
        frameY = -40;
        window.dispatchEvent(new Event("scroll"));
        expect(animate).toHaveBeenCalledTimes(1);
        expect(lift.flying()).toBe(false);
      });

      it("carries on from where its start time puts it, when a scroll moves it mid-flight", () => {
        /** Where a retarget 200ms after animate() starts from (its translate y), given the browser's start time. */
        const retargetedFrom = (startTime: number | null) => {
          now = 1000;
          const { result } = renderHook(() => useLift());
          const lift = result.current;
          let frameY = 0;
          const { el, animate } = pending(() => ({ x: 20, y: frameY }), startTime);
          lift.capture(laidOut(ROW));
          lift.ref(el);
          now += 200;
          frameY = -40;
          window.dispatchEvent(new Event("scroll"));
          expect(animate).toHaveBeenCalledTimes(2);
          expect(lift.flying()).toBe(true);
          lift.rest();
          return Number(/translate\(-?[\d.]+px, (-?[\d.]+)px\)/.exec(String(firstFrame(animate, 1)))?.[1]);
        };
        // Started 100ms late by the browser, it's only 100ms in: nearer the row (331px below) than 200ms in.
        const fromStart = retargetedFrom(1100);
        const fromAsked = retargetedFrom(null);
        expect(fromStart).toBeLessThan(331);
        expect(fromStart).toBeGreaterThan(fromAsked);
      });
    });
  });
});
