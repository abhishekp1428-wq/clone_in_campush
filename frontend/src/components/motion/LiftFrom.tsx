import {
  generateLinearEasing,
  type KeyframeGenerator,
  type MotionStyle,
  spring,
  useReducedMotion,
} from "framer-motion";
import { type RefCallback, useRef } from "react";
import { LIFT } from "@/lib/motion";

/** A box on screen, in CSS pixels from the viewport's top-left corner. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Lift {
  /**
   * Remember where the lift starts: the element that was tapped (a row's
   * drawing). Call it just before showing the cover, on this route or the next.
   */
  capture(el: HTMLElement): void;
  /** For the element that arrives. When it appears, it grows from the captured element into place. */
  ref: RefCallback<HTMLElement>;
  /** For the same element: the maths measure from its top-left corner. */
  style: MotionStyle;
  /**
   * Back: send it home to where it came from, and hold it there until it's
   * gone. Resolves when it arrives, or at once if it never lifted.
   */
  reverse(): Promise<void>;
  /** Stop wherever it is and stand in its own place again (a back that went nowhere). */
  rest(): void;
  /**
   * Whether it's on its way in from a captured row right now. Ask this rather
   * than the element's getAnimations(), which flushes style mid-commit.
   */
  flying(): boolean;
}

/** A tap older than this is history: a cover that appears later just appears. */
const HANDOFF_MS = 1000;
/** Done: within a fifth of a pixel and slower than 5px a second, so the last frame never snaps. */
const REST_PX = 0.2;
const REST_PX_PER_S = 5;
/** Home, as far as going back is concerned: within a pixel of the row. The rest settles behind the page change. */
const HOME_PX = 1;
/** The spring is traced every 10ms, and no lift runs longer than this. */
const STEP_MS = 10;
const MAX_MS = 2000;

const ZERO: Box = { x: 0, y: 0, w: 0, h: 0 };
const STYLE: MotionStyle = { transformOrigin: "0 0" };

/*
 * A finger opens one thing at a time, so there's one capture, kept here
 * rather than in a hook: the row and the cover usually live on different
 * routes, each with its own useLift().
 */
let captured: { box: Box; at: number } | null = null;

const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const plus = (a: Box, b: Box, k = 1): Box => ({ x: a.x + b.x * k, y: a.y + b.y * k, w: a.w + b.w * k, h: a.h + b.h * k });
const minus = (a: Box, b: Box): Box => plus(a, b, -1);
const dot = (a: Box, b: Box) => a.x * b.x + a.y * b.y + a.w * b.w + a.h * b.h;
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** The transform that shows an element laid out at `rest` as `box` (origin top-left). */
const transformFor = (box: Box, rest: Box) =>
  `translate(${round(box.x - rest.x, 2)}px, ${round(box.y - rest.y, 2)}px) ` +
  `scale(${round(box.w / rest.w, 5)}, ${round(box.h / rest.h, 5)})`;

/**
 * One leg of a lift: the element's box goes from `from` to `to` as the
 * spring's progress goes from 0 to 1. Translate and scale both change in step
 * with progress, so WAAPI's own interpolation between the two keyframes is
 * exactly the spring's path, and the spring's shape is its easing.
 */
interface Flight {
  animation: Animation;
  from: Box;
  to: Box;
  progress: KeyframeGenerator<number>;
  duration: number;
  /** When it's within HOME_PX of the end, in ms. */
  arrival: number;
  home: boolean;
  /** When animate() was called (performance.now()): its start, until the browser says. */
  asked: number;
  /** Where the element's container was then: a scroll that leaves it there didn't move the element. */
  frame: Box | null;
}

/** How long a spring takes to come to rest, in ms. */
function settle(progress: KeyframeGenerator<number>): number {
  let t = 0;
  while (t < MAX_MS && !progress.next(t).done) t += STEP_MS;
  return t;
}

/** When a spring over `length` px first comes within `px` of its end, in ms. */
function within(progress: KeyframeGenerator<number>, length: number, px: number, duration: number): number {
  let t = 0;
  while (t < duration && Math.abs(1 - progress.next(t).value) * length > px) t += STEP_MS;
  return Math.min(t, duration);
}

/**
 * Plays `el` from `from` to `to`, carrying on at `velocity` (px/s of each of
 * x, y, w and h). Measures `el` where it's laid out, so nothing else may be
 * playing on it. Null when there's nothing to play, or this browser can't
 * play it (no `linear()` easing): then it's simply in place.
 */
function fly(el: HTMLElement, from: Box, to: Box, velocity: Box, home: boolean): Flight | null {
  if (typeof el.animate !== "function") return null;
  const rest = boxOf(el);
  if (rest.w <= 0 || rest.h <= 0) return null;
  // Read alongside the element's own box, before animate() dirties style.
  const frame = el.parentElement ? boxOf(el.parentElement) : null;
  const path = minus(to, from);
  const length = Math.max(Math.abs(path.x), Math.abs(path.y), Math.abs(path.w), Math.abs(path.h));
  if (length < REST_PX && !home) return null;

  // Of the speed it already had, the part along this path, in paths a second.
  const speed = length < REST_PX ? 0 : dot(velocity, path) / dot(path, path);
  const progress = spring({
    keyframes: [0, 1],
    velocity: speed,
    stiffness: LIFT.stiffness,
    damping: LIFT.damping,
    restDelta: REST_PX / Math.max(length, REST_PX),
    restSpeed: REST_PX_PER_S / Math.max(length, REST_PX),
  });
  const duration = length < REST_PX ? 0 : settle(progress);
  const arrival = within(progress, length, HOME_PX, duration);
  const easing =
    duration > 0 ? generateLinearEasing((p) => progress.next(p * duration).value, duration, STEP_MS) : "linear";
  try {
    const animation = el.animate([{ transform: transformFor(from, rest) }, { transform: transformFor(to, rest) }], {
      duration,
      easing,
      // Going home, it stays on the row until the cover is gone. Arriving, it
      // just ends: its last frame is where it's laid out, so nothing is left.
      fill: home ? "forwards" : "none",
    });
    return { animation, from, to, progress, duration, arrival, home, asked: performance.now(), frame };
  } catch {
    return null;
  }
}

/**
 * How far into a flight it is, in ms. Timed by the wall clock, not the
 * animation's currentTime, which lags under load while the compositor plays
 * on. A busy main thread may not have heard the start time yet (startTime
 * null) when the compositor has already flown it: then it's timed from the
 * animate() call, never from 0, which would put it back on the row.
 */
function elapsed(flight: Flight): number {
  const start = flight.animation.startTime;
  return Math.max(0, performance.now() - (start === null ? flight.asked : Number(start)));
}

/** Where a flight has got to, and how fast it's going there. */
function sample(flight: Flight): { box: Box; velocity: Box } {
  const t = Math.min(flight.duration, elapsed(flight));
  const path = minus(flight.to, flight.from);
  const p = flight.progress.next(t).value;
  const v = flight.progress.velocity?.(t) ?? 0;
  return { box: plus(flight.from, path, p), velocity: plus(ZERO, path, v) };
}

function createLift(reduced: () => boolean): Lift {
  let el: HTMLElement | null = null;
  /** The capture this element lifted from, and where it was. */
  let used: typeof captured = null;
  let flight: Flight | null = null;
  /** Home, holding on the row. */
  let held: Animation | null = null;
  let homing: { done: Promise<void>; arrive: () => void } | null = null;
  let arrivalTimer = 0;

  const arrive = () => {
    homing?.arrive();
  };

  const halt = () => {
    flight?.animation.cancel();
    flight = null;
    held?.cancel();
    held = null;
    window.clearTimeout(arrivalTimer);
    window.removeEventListener("scroll", retarget, true);
  };

  function play(from: Box, to: Box, velocity: Box, home: boolean) {
    halt();
    const target = el;
    const next = target && fly(target, from, to, velocity, home);
    if (!next) {
      if (home) arrive();
      return;
    }
    flight = next;
    window.addEventListener("scroll", retarget, { capture: true, passive: true });
    // Back can go on once it's on the row; the sub-pixel settle needn't hold the page up.
    if (home) arrivalTimer = window.setTimeout(arrive, next.arrival);
    next.animation.onfinish = () => {
      if (flight === next) land(next);
    };
  }

  /** It's there: going home, it holds on the row; arriving, it's simply in its place. */
  function land(done: Flight) {
    flight = null;
    window.removeEventListener("scroll", retarget, true);
    if (done.home) {
      held = done.animation;
      arrive();
    } else {
      // Its last frame is where it's laid out; ending it now leaves nothing behind.
      done.animation.cancel();
      if (captured === used) captured = null;
    }
  }

  /*
   * Opening a page puts it back at the top, which moves the cover's place
   * after the lift has started. Carry on from where it is on screen, at the
   * speed it's going, towards its new place.
   */
  function retarget() {
    if (!flight || !el) return;
    // Landed already (the compositor plays on while the main thread is busy,
    // and the finish is only heard later): it's done, not flown again.
    if (elapsed(flight) >= flight.duration) {
      land(flight);
      return;
    }
    // A scroll that didn't move it (the page change had already put the page
    // at the top, and the event only arrives now) is no reason to start again.
    // On a busy main thread a new flight would only begin after the stall,
    // from where this thread last saw it, flying it from the row once more.
    // A container with no box (not laid out) can't tell, so then it retargets.
    if (flight.frame && (flight.frame.w > 0 || flight.frame.h > 0) && el.parentElement) {
      const frame = boxOf(el.parentElement);
      if (Math.abs(frame.x - flight.frame.x) < REST_PX && Math.abs(frame.y - flight.frame.y) < REST_PX) return;
    }
    const { box, velocity } = sample(flight);
    const { home, to } = flight;
    flight.animation.cancel();
    flight = null;
    play(box, home ? to : boxOf(el), velocity, home);
  }

  return {
    style: STYLE,

    capture(source) {
      if (reduced()) return;
      captured = { box: boxOf(source), at: performance.now() };
    },

    ref(node) {
      if (!node) return;
      el = node;
      const start = captured;
      if (!reduced() && start && performance.now() - start.at <= HANDOFF_MS) {
        used = start;
        // Before the first paint: the cover is never seen in place first.
        play(start.box, boxOf(node), ZERO, false);
      }
      return () => {
        halt();
        arrive();
        el = null;
      };
    },

    reverse() {
      if (homing) return homing.done;
      const source = used?.box;
      if (reduced() || !el || !source) return Promise.resolve();
      if (captured === used) captured = null;
      let done!: () => void;
      const promise = new Promise<void>((resolve) => {
        done = resolve;
      });
      homing = {
        done: promise,
        arrive: () => {
          homing = null;
          done();
        },
      };
      const now = flight ? sample(flight) : { box: boxOf(el), velocity: ZERO };
      play(now.box, source, now.velocity, true);
      return promise;
    },

    rest() {
      halt();
      arrive();
    },

    flying() {
      return flight !== null && !flight.home;
    },
  };
}

/**
 * Lift: a measured-rect FLIP from one element to another — a game's drawing
 * growing from its row into the cover, and back. Transform only, on the
 * compositor, following the `LIFT` spring; interrupting it carries its speed
 * on. No framer `layout`. Put `ref` and `style` on the arriving element,
 * which should have no transform of its own (wrap a crooked sheet in it).
 * With reduced motion it does nothing.
 */
export function useLift(): Lift {
  const reduce = useReducedMotion() === true;
  const reduceNow = useRef(reduce);
  reduceNow.current = reduce;
  const lift = useRef<Lift | null>(null);
  lift.current ??= createLift(() => reduceNow.current);
  return lift.current;
}
