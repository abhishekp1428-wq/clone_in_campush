import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { motion } from "framer-motion";
import { StrictMode, type ReactNode, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FLIP_MS, INK_MS, UNFOLD_MS } from "@/lib/motion";
import { InkPath } from "./InkPath";
import { type Lift, useLift } from "./LiftFrom";
import { PageFlip } from "./PageFlip";
import { Unfold } from "./Unfold";

// Reduced motion is the device's setting; each test picks one.
const prefs = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => {
  const actual = await importOriginal<typeof FramerMotion>();
  return { ...actual, useReducedMotion: () => prefs.reduce };
});

/**
 * jsdom has no Web Animations, so a stand-in records what each primitive
 * asks the browser to play, and lets a test end it.
 */
class FakeAnimation {
  onfinish: (() => void) | null = null;
  playState: AnimationPlayState = "running";
  startTime: number | null;
  constructor(startTime: number) {
    this.startTime = startTime;
  }
  cancel() {
    this.playState = "idle";
  }
  finish() {
    if (this.playState !== "running") return;
    this.playState = "finished";
    this.onfinish?.();
  }
}

interface Played {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  animation: FakeAnimation;
}

let played: Played[] = [];
let now = 0;

function withAnimations() {
  played = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: function animate(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const animation = new FakeAnimation(now);
      played.push({ el: this, keyframes, options, animation });
      return animation;
    },
  });
}

function last(): Played {
  const entry = played.at(-1);
  if (!entry) throw new Error("nothing was played");
  return entry;
}

beforeEach(() => {
  // Time only moves on: a lift a test leaves unfinished is long stale by the next.
  now += 60_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "animate");
  prefs.reduce = false;
});

// ─── Ink ────────────────────────────────────────────────────────────────────

const STROKE = "M4 4L60 60";

function Ink(props: { drawn: boolean; delay?: number }) {
  return (
    <svg viewBox="0 0 64 64">
      <InkPath d={STROKE} stroke="hsl(var(--primary))" width={3} {...props} />
    </svg>
  );
}

function strokeOf(container: HTMLElement): SVGPathElement {
  const path = container.querySelector("path");
  if (!path) throw new Error("no path");
  return path;
}

describe("InkPath", () => {
  it("with reduced motion, a stroke is drawn the moment it's made", () => {
    prefs.reduce = true;
    withAnimations();
    const { container, rerender } = render(<Ink drawn={false} />);
    const path = strokeOf(container);
    expect(path).toHaveAttribute("pathLength", "1");
    expect(path).toHaveAttribute("stroke-dashoffset", "1");

    rerender(<Ink drawn />);
    expect(path).toHaveAttribute("stroke-dashoffset", "0");
    expect(path).not.toHaveAttribute("visibility", "hidden");
    expect(played).toHaveLength(0);
  });

  it("draws itself along its path, over INK_MS, when it turns drawn", () => {
    withAnimations();
    const { container, rerender } = render(<Ink drawn={false} />);
    const path = strokeOf(container);
    expect(path).toHaveAttribute("visibility", "hidden");
    expect(played).toHaveLength(0);

    rerender(<Ink drawn />);
    const ink = last();
    expect(ink.el).toBe(path);
    expect(ink.keyframes.map((k) => Number(k.strokeDashoffset))).toEqual([1, 0]);
    expect(ink.options.duration).toBe(INK_MS);
    // At rest it is simply drawn: nothing is held once the stroke is done.
    expect(ink.options.fill).not.toBe("forwards");
    expect(path).toHaveAttribute("stroke-dashoffset", "0");
  });

  it("waits its delay, in seconds, with the stroke still undrawn", () => {
    withAnimations();
    const { rerender } = render(<Ink drawn={false} delay={0.12} />);
    rerender(<Ink drawn delay={0.12} />);
    expect(last().options.delay).toBe(120);
    expect(last().options.fill).toBe("backwards");
  });

  it("shows a move made before it was on screen as already drawn", () => {
    withAnimations();
    const { container } = render(
      <StrictMode>
        <Ink drawn />
      </StrictMode>,
    );
    expect(strokeOf(container)).toHaveAttribute("stroke-dashoffset", "0");
    expect(played).toHaveLength(0);
  });

  it("taking a move back stops the stroke and hides it", () => {
    withAnimations();
    const { container, rerender } = render(<Ink drawn={false} />);
    rerender(<Ink drawn />);
    const ink = last();
    rerender(<Ink drawn={false} />);
    expect(ink.animation.playState).toBe("idle");
    expect(strokeOf(container)).toHaveAttribute("stroke-dashoffset", "1");
  });
});

// ─── Flip ───────────────────────────────────────────────────────────────────

function Book({ ball, onTurned }: { ball: number; onTurned: () => void }) {
  return (
    <PageFlip flipKey={ball} onTurned={onTurned} className="bg-paper">
      <span>Page {2 * ball + 1}</span>
    </PageFlip>
  );
}

describe("PageFlip", () => {
  it("with reduced motion, says the page has turned at once", () => {
    prefs.reduce = true;
    withAnimations();
    const onTurned = vi.fn();
    const { rerender } = render(<Book ball={0} onTurned={onTurned} />);
    expect(onTurned).not.toHaveBeenCalled();

    rerender(<Book ball={1} onTurned={onTurned} />);
    expect(onTurned).toHaveBeenCalledTimes(1);
    expect(played).toHaveLength(0);
  });

  it("doesn't turn when it first opens", () => {
    withAnimations();
    const onTurned = vi.fn();
    render(
      <StrictMode>
        <Book ball={3} onTurned={onTurned} />
      </StrictMode>,
    );
    expect(played).toHaveLength(0);
    expect(onTurned).not.toHaveBeenCalled();
  });

  it("turns the right page on its spine, then says so", () => {
    withAnimations();
    const onTurned = vi.fn();
    const { rerender } = render(<Book ball={0} onTurned={onTurned} />);
    rerender(<Book ball={1} onTurned={onTurned} />);

    const turn = last();
    // The page that turns is the one with the writing on it.
    expect(turn.el).toContainElement(screen.getByText("Page 3"));
    expect(String(turn.keyframes[0]?.transform)).toMatch(/rotateY\(0deg\)/);
    expect(String(turn.keyframes[1]?.transform)).toMatch(/rotateY\(-178deg\)/);
    expect(turn.options.duration).toBe(FLIP_MS);
    expect(onTurned).not.toHaveBeenCalled();

    act(() => turn.animation.finish());
    expect(onTurned).toHaveBeenCalledTimes(1);
    // Turned, the page lies flat again: nothing is left holding it.
    expect(turn.animation.playState).toBe("idle");
    expect((turn.el as HTMLElement).style.transform).toBe("");
  });

  it("turns a page with a plain paper back: the writing hides past vertical, the paper doesn't", () => {
    withAnimations();
    const onTurned = vi.fn();
    const { rerender } = render(<Book ball={0} onTurned={onTurned} />);
    rerender(<Book ball={1} onTurned={onTurned} />);
    const leaf = last().el as HTMLElement;
    // The leaf keeps its paper on both sides, in 3D, so its back is seen as it comes down.
    expect(leaf).toHaveClass("[transform-style:preserve-3d]", "[background:inherit]");
    expect(leaf).not.toHaveClass("backface-hidden");
    const front = screen.getByText("Page 3").closest("[data-front]");
    expect(front?.parentElement).toBe(leaf);
    expect(front).toHaveClass("backface-hidden");
  });

  it("a new ball mid-turn starts the turn again and calls back once", () => {
    withAnimations();
    const onTurned = vi.fn();
    const { rerender } = render(<Book ball={0} onTurned={onTurned} />);
    rerender(<Book ball={1} onTurned={onTurned} />);
    const first = last();
    rerender(<Book ball={2} onTurned={onTurned} />);
    const second = last();

    expect(second).not.toBe(first);
    expect(first.animation.playState).toBe("idle");
    act(() => first.animation.finish());
    expect(onTurned).not.toHaveBeenCalled();

    act(() => second.animation.finish());
    expect(onTurned).toHaveBeenCalledTimes(1);
  });

  it("put away mid-turn, never calls back", () => {
    withAnimations();
    const onTurned = vi.fn();
    const { rerender, unmount } = render(<Book ball={0} onTurned={onTurned} />);
    rerender(<Book ball={1} onTurned={onTurned} />);
    const turn = last();
    unmount();
    act(() => turn.animation.finish());
    expect(onTurned).not.toHaveBeenCalled();
  });
});

// ─── Unfold ─────────────────────────────────────────────────────────────────

function Chit({ open }: { open: boolean }) {
  return (
    <Unfold open={open}>
      <p>Book Cricket</p>
    </Unfold>
  );
}

describe("Unfold", () => {
  it("shows the chit only while it's open", () => {
    prefs.reduce = true;
    const { rerender } = render(<Chit open={false} />);
    expect(screen.queryByText("Book Cricket")).not.toBeInTheDocument();

    rerender(<Chit open />);
    expect(screen.getByText("Book Cricket")).toBeInTheDocument();

    rerender(<Chit open={false} />);
    expect(screen.queryByText("Book Cricket")).not.toBeInTheDocument();
  });

  it("with reduced motion, the chit is simply there, a little crooked", () => {
    prefs.reduce = true;
    withAnimations();
    render(<Chit open />);
    const chit = screen.getByText("Book Cricket").parentElement;
    expect(chit?.style.transform).toBe("rotate(-1deg)");
    expect(played).toHaveLength(0);
  });

  it("opens from its fold and settles where it rests", () => {
    withAnimations();
    const { rerender } = render(<Chit open={false} />);
    rerender(<Chit open />);
    const unfold = last();
    expect(unfold.el).toContainElement(screen.getByText("Book Cricket"));
    expect(unfold.options.duration).toBe(UNFOLD_MS);
    expect(unfold.keyframes.map((k) => k.transform)).toEqual([
      "scaleY(0.08) rotate(-4deg)",
      "scaleY(1.04) rotate(1deg)",
      "scaleY(1) rotate(-1deg)",
    ]);
    expect(unfold.keyframes[1]?.offset).toBe(0.55);
    // The last frame is the resting crook, so nothing jumps when it ends.
    expect((unfold.el as HTMLElement).style.transform).toBe("rotate(-1deg)");
  });
});

// ─── Lift ───────────────────────────────────────────────────────────────────

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where each element is laid out, by its test id. */
const layout = new Map<string, Box>();

function rect({ x, y, w, h }: Box): DOMRect {
  return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) };
}

/** A transform, as the numbers in it: translate x, y, then scale x, y. */
function numbers(transform: unknown): number[] {
  return (String(transform).match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
}

const ROW: Box = { x: 20, y: 400, w: 40, h: 40 };
const COVER: Box = { x: 0, y: 100, w: 200, h: 120 };

let lift: Lift | null = null;

function Games({ open }: { open: boolean }) {
  const current = useLift();
  useEffect(() => {
    lift = current;
  });
  return (
    <>
      <button type="button" data-testid="row" onClick={(e) => current.capture(e.currentTarget)}>
        Book Cricket
      </button>
      {open && <motion.div data-testid="cover" ref={current.ref} style={current.style} />}
    </>
  );
}

function home(): Lift {
  if (!lift) throw new Error("not rendered");
  return lift;
}

function renderGames(wrap: (node: ReactNode) => ReactNode = (node) => node) {
  const view = render(wrap(<Games open={false} />));
  return { ...view, open: () => view.rerender(wrap(<Games open />)) };
}

describe("useLift", () => {
  beforeEach(() => {
    layout.clear();
    layout.set("row", ROW);
    layout.set("cover", COVER);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return rect(layout.get(this.dataset.testid ?? "") ?? { x: 0, y: 0, w: 0, h: 0 });
    });
  });

  it("with reduced motion, does nothing: the cover is simply there", async () => {
    prefs.reduce = true;
    withAnimations();
    const games = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    games.open();
    expect(played).toHaveLength(0);
    await expect(home().reverse()).resolves.toBeUndefined();
    expect(played).toHaveLength(0);
  });

  it("grows the cover from the row that was tapped, by transform alone", () => {
    withAnimations();
    const games = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    games.open();

    const flight = last();
    const cover = screen.getByTestId("cover");
    expect(flight.el).toBe(cover);
    expect(flight.keyframes.every((k) => Object.keys(k).every((key) => key === "transform" || key === "offset"))).toBe(
      true,
    );
    // From the row: moved onto it and scaled to its size (origin top-left)…
    const [dx, dy, sx, sy] = numbers(flight.keyframes[0]?.transform);
    expect(dx).toBeCloseTo(ROW.x - COVER.x);
    expect(dy).toBeCloseTo(ROW.y - COVER.y);
    expect(sx).toBeCloseTo(ROW.w / COVER.w);
    expect(sy).toBeCloseTo(ROW.h / COVER.h);
    // …to where the cover lies.
    expect(numbers(flight.keyframes[1]?.transform)).toEqual([0, 0, 1, 1]);
    expect(String(flight.options.easing)).toMatch(/^linear\(/);
    expect(cover.style.transformOrigin).toMatch(/^0(px)? 0(px)?/);

    act(() => flight.animation.finish());
    // At rest there's no transform left on it, inline or held.
    expect(flight.options.fill ?? "none").toBe("none");
    expect(cover.style.transform).toBe("");
  });

  it("still lifts once under StrictMode's double mount", () => {
    withAnimations();
    const games = renderGames((node) => <StrictMode>{node}</StrictMode>);
    fireEvent.click(screen.getByTestId("row"));
    games.open();
    const running = played.filter((p) => p.animation.playState === "running");
    expect(running).toHaveLength(1);
    expect(numbers(running[0]?.keyframes[0]?.transform)[0]).toBeCloseTo(ROW.x - COVER.x);
  });

  it("opened without a tap, or long after one, the cover is simply there", () => {
    withAnimations();
    const first = renderGames();
    first.open();
    expect(played).toHaveLength(0);
    first.unmount();

    const second = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    now += 5000;
    second.open();
    expect(played).toHaveLength(0);
  });

  it("back plays it home to the row from wherever it is, then holds it there", async () => {
    withAnimations();
    const games = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    games.open();
    const out = last();

    now += 90;
    let arrived = false;
    let back: Promise<void> = Promise.resolve();
    act(() => {
      back = home()
        .reverse()
        .then(() => {
          arrived = true;
        });
    });
    const homeward = last();
    expect(homeward).not.toBe(out);
    expect(out.animation.playState).toBe("idle");

    // It starts where the lift had got to: part way, neither at the row nor in place.
    const [dx, dy, sx] = numbers(homeward.keyframes[0]?.transform);
    expect(dx).toBeGreaterThan(0);
    expect(dx).toBeLessThan(ROW.x - COVER.x);
    expect(dy).toBeGreaterThan(0);
    expect(dy).toBeLessThan(ROW.y - COVER.y);
    expect(sx).toBeGreaterThan(ROW.w / COVER.w);
    expect(sx).toBeLessThan(1);
    // And ends on the row, held there until the cover is gone.
    const [hx, hy, hsx, hsy] = numbers(homeward.keyframes[1]?.transform);
    expect(hx).toBeCloseTo(ROW.x - COVER.x);
    expect(hy).toBeCloseTo(ROW.y - COVER.y);
    expect(hsx).toBeCloseTo(ROW.w / COVER.w);
    expect(hsy).toBeCloseTo(ROW.h / COVER.h);
    expect(homeward.options.fill).toBe("forwards");

    await Promise.resolve();
    expect(arrived).toBe(false);
    act(() => homeward.animation.finish());
    await back;
    expect(arrived).toBe(true);
  });

  it("lets back go on once the cover is on the row, not after its last sub-pixel", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      withAnimations();
      const games = renderGames();
      fireEvent.click(screen.getByTestId("row"));
      games.open();
      act(() => last().animation.finish());

      let arrived = false;
      act(() => {
        void home()
          .reverse()
          .then(() => {
            arrived = true;
          });
      });
      const homeward = last();
      const settled = Number(homeward.options.duration);
      await act(async () => {
        vi.advanceTimersByTime(settled - 60);
      });
      expect(arrived).toBe(true);
      expect(homeward.animation.playState).toBe("running");
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets go of the row and stands in place again when back went nowhere", async () => {
    withAnimations();
    const games = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    games.open();
    act(() => last().animation.finish());
    let back: Promise<void> = Promise.resolve();
    act(() => {
      back = home().reverse();
    });
    const homeward = last();
    act(() => homeward.animation.finish());
    await back;
    // Held on the row, until the cover is told to stay after all.
    expect(homeward.animation.playState).toBe("finished");
    act(() => home().rest());
    expect(homeward.animation.playState).toBe("idle");
  });

  it("keeps the cover where it was on screen when the page scrolls under it", () => {
    withAnimations();
    const games = renderGames();
    fireEvent.click(screen.getByTestId("row"));
    games.open();
    const out = last();

    // The new page is put back at the top: the cover's place moves up 300px.
    layout.set("cover", { ...COVER, y: COVER.y - 300 });
    fireEvent.scroll(window);
    const retargeted = last();
    expect(retargeted).not.toBe(out);
    expect(out.animation.playState).toBe("idle");
    // Still over the row on screen, now measured from the cover's new place.
    const [dx, dy] = numbers(retargeted.keyframes[0]?.transform);
    expect(dx).toBeCloseTo(ROW.x - COVER.x);
    expect(dy).toBeCloseTo(ROW.y - (COVER.y - 300));
    expect(numbers(retargeted.keyframes[1]?.transform)).toEqual([0, 0, 1, 1]);
  });
});
