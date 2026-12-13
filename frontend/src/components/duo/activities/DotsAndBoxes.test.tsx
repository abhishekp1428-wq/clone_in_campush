import { act, createEvent, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { formatShortDate } from "@/lib/date";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { lineName } from "@/lib/games/dots";
import { newDuo } from "@/state/duo/model";
import type { DotsAndBoxesRun, DotsMove, Duo, Participant, ProfileId } from "@/types";
import { DotsAndBoxes } from "./DotsAndBoxes";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const refresh = vi.fn();
const handle: {
  run: DotsAndBoxesRun | undefined;
  error: string | null;
  limit: null;
  busy: boolean;
} = { run: undefined, error: null, limit: null, busy: false };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, answer, end, restart, refresh }),
}));

const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter, clock: COMPLETED_AT }) }));

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();
const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");

function move(by: Participant, at: number, closed: number[] = []): DotsMove {
  return { by, at, madeAt: COMPLETED_AT, closed };
}

function emptyLines(): (Participant | null)[] {
  return Array.from({ length: 40 }, () => null);
}

function emptyBoxes(): (Participant | null)[] {
  return Array.from({ length: 16 }, () => null);
}

function run(over: Partial<DotsAndBoxesRun> = {}): DotsAndBoxesRun {
  return {
    id: "run-1",
    kind: "dots_and_boxes",
    status: "inProgress",
    startedBy: "me",
    startedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    lines: emptyLines(),
    boxes: emptyBoxes(),
    moves: [],
    turn: "me",
    score: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

function completed(over: Partial<DotsAndBoxesRun> = {}): DotsAndBoxesRun {
  const lines = Array.from({ length: 40 }, (_, index): Participant => (index % 2 === 0 ? "me" : "them"));
  const boxes = Array.from({ length: 16 }, (_, index): Participant => (index < 9 ? "me" : "them"));
  return run({
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    lines,
    boxes,
    moves: [move("me", 38), move("them", 39, [15])],
    turn: null,
    score: { mine: 9, theirs: 7 },
    winner: "me",
    ...over,
  });
}

function props(over: Partial<ActivityScreenProps> = {}): ActivityScreenProps {
  return {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live: false,
    onClose,
    onTalk,
    ...over,
  };
}

const game = (over: Partial<ActivityScreenProps> = {}) => <DotsAndBoxes {...props(over)} />;
const lineButton = (at: number, owner: Participant | null = null) =>
  screen.getByRole("button", { name: lineName(at, owner, "Kavya") });
const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');

describe("Dots & Boxes while a move sends", () => {
  it("keeps the targets steady: no flicker to disabled, and a tap picks nothing", () => {
    handle.run = run();
    handle.busy = true;
    render(game());
    expect(lineButton(0)).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(lineButton(0));
    expect(lineButton(0)).toHaveAttribute("aria-pressed", "false");
  });
});

let animateFrames: Keyframe[][] = [];
const animatedPrototypes = [HTMLElement.prototype, SVGElement.prototype] as const;
const originalAnimate = animatedPrototypes.map((prototype) => Object.getOwnPropertyDescriptor(prototype, "animate"));

function watchInk() {
  animateFrames = [];
  const animate = function animate(this: Element, frames: Keyframe[] | PropertyIndexedKeyframes) {
    if (Array.isArray(frames)) animateFrames.push(frames);
    const animation = Object.create(null) as Animation;
    Object.assign(animation, { cancel() {}, finished: Promise.resolve(animation) });
    return animation;
  };
  for (const prototype of animatedPrototypes) {
    Object.defineProperty(prototype, "animate", { configurable: true, writable: true, value: animate });
  }
}

function inkCalls() {
  return animateFrames.filter((frames) => frames.some((frame) => "strokeDashoffset" in frame));
}

async function settle() {
  await act(async () => {});
}

function pointsOf(polygon: SVGPolygonElement): [number, number][] {
  return (polygon.getAttribute("points") ?? "").split(/\s+/).map((pair) => {
    const [x, y] = pair.split(",").map(Number);
    return [x ?? Number.NaN, y ?? Number.NaN];
  });
}

function containsPoint(polygon: readonly [number, number][], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i] ?? [0, 0];
    const [xj, yj] = polygon[j] ?? [0, 0];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

function overlapsArea(first: readonly [number, number][], second: readonly [number, number][]): boolean {
  for (const polygon of [first, second]) {
    for (let index = 0; index < polygon.length; index += 1) {
      const [x1, y1] = polygon[index] ?? [0, 0];
      const [x2, y2] = polygon[(index + 1) % polygon.length] ?? [0, 0];
      const axis = [y1 - y2, x2 - x1] as const;
      const projectionA = first.map(([x, y]) => x * axis[0] + y * axis[1]);
      const projectionB = second.map(([x, y]) => x * axis[0] + y * axis[1]);
      const overlap =
        Math.min(Math.max(...projectionA), Math.max(...projectionB)) -
        Math.max(Math.min(...projectionA), Math.min(...projectionB));
      if (overlap <= 0) return false;
    }
  }
  return true;
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  handle.run = undefined;
  handle.error = null;
  handle.busy = false;
  answer.mockImplementation(async () => handle.run ?? null);
  end.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  animatedPrototypes.forEach((prototype, index) => {
    const descriptor = originalAnimate[index];
    if (descriptor) Object.defineProperty(prototype, "animate", descriptor);
    else Reflect.deleteProperty(prototype, "animate");
  });
});

describe("Dots & Boxes screen", () => {
  it("opens on the error, with Try again, when the game couldn't start", () => {
    const { rerender } = render(game());
    expect(screen.getByText("Opening the game…")).toBeInTheDocument();
    handle.error = "Couldn't connect.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't connect.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(restart).toHaveBeenCalledOnce();
  });

  it("shows a failed send as plain centred text in every phase that sends", async () => {
    handle.run = run({
      lines: Object.assign(emptyLines(), {
        0: "me",
        4: "them",
        20: "me",
        1: "them",
        5: "me",
        22: "them",
        21: "me",
      }),
      boxes: Object.assign(emptyBoxes(), { 0: "me", 1: "me" }),
      moves: [
        move("me", 0),
        move("them", 4),
        move("me", 20),
        move("them", 1),
        move("me", 5),
        move("them", 22),
        move("me", 21, [0, 1]),
      ],
      turn: "me",
      score: { mine: 2, theirs: 0 },
    });
    answer.mockImplementation(async () => {
      handle.error = "Couldn't connect.";
      return null;
    });
    const { rerender } = render(game());
    expect(screen.getByText("Go again.")).toBeInTheDocument();
    fireEvent.click(lineButton(3));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Draw this line" })));
    rerender(game());
    const alert = screen.getByRole("alert");
    expect(alert.tagName).toBe("P");
    expect(alert).toHaveClass("text-center");
    expect(alert).toHaveTextContent("Couldn't connect.");
    expect(alert.closest('[class*="ring-"], [class*="border"]')).toBeNull();
  });

  it("shows a failed End game in every phase that offers it", async () => {
    for (const turn of ["me", "them"] as const) {
      handle.run = run({ turn });
      handle.error = null;
      end.mockImplementationOnce(async () => {
        handle.error = "Couldn't end the game.";
        return null;
      });
      const view = render(game({ live: true }));
      expect(screen.getByText(turn === "me" ? "Close a box and you go again." : "Kavya's move.")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      await waitFor(() => expect(end).toHaveBeenCalledTimes(turn === "me" ? 1 : 2));
      view.rerender(game({ live: true }));
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
      expect(onClose).not.toHaveBeenCalled();
      view.unmount();
    }

    handle.run = run();
    end.mockResolvedValueOnce(run({ status: "completed", ended: true, turn: null }));
    render(game());
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await waitFor(() => expect(end).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("offers no End game on a finished run, and opens on the finish", () => {
    handle.run = completed();
    render(game());
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
  });

  it("restores itself on reload: own state checked, nothing animated", () => {
    motion.reduce = false;
    watchInk();
    handle.run = run({
      lines: Object.assign(emptyLines(), { 4: "me", 20: "them", 21: "me" }),
      boxes: Object.assign(emptyBoxes(), { 0: "me", 1: "them" }),
      moves: [move("me", 4), move("them", 20), move("me", 21, [0])],
      score: { mine: 1, theirs: 0 },
      turn: "me",
    });
    render(game());
    expect(lineButton(4, "me")).toBeInTheDocument();
    expect(lineButton(20, "them")).toBeInTheDocument();
    expect(screen.getByText("S")).toBeInTheDocument();
    expect(screen.getByText("K")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(inkCalls()).toHaveLength(0);
  });

  it("animates only what arrives while you watch", () => {
    motion.reduce = false;
    watchInk();
    const previous = run({
      lines: Object.assign(emptyLines(), { 0: "me", 20: "them", 4: "me" }),
      moves: [move("me", 0), move("them", 20), move("me", 4)],
      turn: "them",
    });
    handle.run = previous;
    const { rerender } = render(game());
    const landed = run({
      lines: Object.assign(emptyLines(), { 0: "me", 20: "them", 4: "me", 21: "them" }),
      boxes: Object.assign(emptyBoxes(), { 0: "them" }),
      moves: [...previous.moves, move("them", 21, [0])],
      turn: "them",
      score: { mine: 0, theirs: 1 },
    });
    handle.run = landed;
    rerender(game());
    expect(inkCalls()).toHaveLength(1);
  });

  it("sends one command for a double tap", async () => {
    const pending: { resolve: (value: DotsAndBoxesRun | null) => void } = {
      resolve: () => undefined,
    };
    answer.mockImplementation(() => new Promise<DotsAndBoxesRun | null>((done) => (pending.resolve = done)));
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    const view = render(game());
    fireEvent.click(lineButton(4));
    fireEvent.click(screen.getByRole("button", { name: "Draw this line" }));
    fireEvent.click(screen.getByRole("button", { name: "Draw this line" }));
    expect(answer).toHaveBeenCalledTimes(1);
    pending.resolve(null);
    await settle();
    view.unmount();

    answer.mockClear();
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    render(game());
    fireEvent.click(lineButton(4));
    fireEvent.click(lineButton(4));
    fireEvent.click(lineButton(4));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 4 });
    pending.resolve(null);
    await settle();
  });

  it("drops a stale pick when its turn has passed", () => {
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    const { rerender } = render(game());
    fireEvent.click(lineButton(4));
    expect(lineButton(4)).toHaveAttribute("aria-pressed", "true");
    handle.run = run({
      lines: Object.assign(emptyLines(), { 0: "me", 20: "them", 4: "me" }),
      moves: [move("me", 0), move("them", 20), move("me", 4)],
      turn: "them",
    });
    rerender(game());
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Draw this line" })).toBeDisabled();
    expect(answer).not.toHaveBeenCalled();
  });

  it("announces each move and the finish in a live region there from the start", async () => {
    handle.run = undefined;
    const { container, rerender } = render(game());
    const region = liveRegion(container);
    expect(region).not.toBeNull();
    expect(region).toBeEmptyDOMElement();
    handle.run = run();
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toBeEmptyDOMElement();
    handle.run = run({
      lines: Object.assign(emptyLines(), { 4: "them" }),
      moves: [move("them", 4)],
      turn: "me",
    });
    rerender(game());
    await waitFor(() => expect(region).toHaveTextContent("Kavya drew the line between dot 6 and dot 7."));
    handle.run = completed({ winner: "them", score: { mine: 7, theirs: 9 } });
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("Kavya takes it.");
  });

  it("moves with the arrow keys, acts with Enter or Space, one tab stop", async () => {
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    render(game());
    const first = lineButton(0);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = lineButton(1);
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowDown" });
    expect(lineButton(21)).toHaveFocus();
    expect(
      screen
        .getAllByRole("button")
        .filter((button) => button.getAttribute("tabindex") === "0" && button.closest('[aria-label="The board"]')),
    ).toHaveLength(1);

    const target = lineButton(4);
    target.focus();
    fireEvent.keyDown(target, { key: "Enter" });
    expect(target).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(target, { key: "Enter" });
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 4 }));

    const space = createEvent.keyDown(lineButton(5), { key: " " });
    fireEvent(lineButton(5), space);
    expect(space.defaultPrevented).toBe(true);
  });

  it("words the wait truthfully, with her real name", () => {
    handle.run = run({ turn: "me" });
    let view = render(game({ live: true }));
    expect(screen.getByText("Your move.")).toBeInTheDocument();
    expect(screen.getByText("Close a box and you go again.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({
      lines: Object.assign(emptyLines(), { 0: "me", 20: "them", 4: "me", 21: "them" }),
      boxes: Object.assign(emptyBoxes(), { 0: "them" }),
      moves: [move("me", 0), move("them", 20), move("me", 4), move("them", 21, [0])],
      turn: "them",
      score: { mine: 0, theirs: 1 },
    });
    view = render(game({ live: true }));
    expect(screen.getByText("Kavya goes again.")).toBeInTheDocument();
    expect(screen.getByText("Kavya closed a box.")).toBeInTheDocument();
    view.unmount();

    view = render(game({ live: false }));
    expect(screen.getByText("Kavya goes again.")).toBeInTheDocument();
    expect(screen.getByText("Kavya closed a box. They go again whenever they're next here.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ turn: "them" });
    view = render(game({ live: true }));
    expect(screen.getByText("Kavya's move.")).toBeInTheDocument();
    expect(screen.getByText("Kavya is choosing…")).toBeInTheDocument();
    view.unmount();

    view = render(game({ live: true }));
    view.rerender(game({ live: false }));
    expect(screen.getByText("Kavya stepped away.")).toBeInTheDocument();
    expect(screen.getByText("The game is saved.")).toBeInTheDocument();
  });

  it("shows the server's result, never its own", () => {
    handle.run = completed({
      boxes: Array.from({ length: 16 }, () => "me"),
      score: { mine: 9, theirs: 7 },
      winner: "them",
    });
    render(game());
    expect(screen.getByRole("heading", { name: "Kavya takes it." })).toBeInTheDocument();
  });

  it("finishes on GameFinish", async () => {
    handle.run = completed();
    const { container } = render(game());
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(screen.getByText("You won")).toBeInTheDocument();
    const day = formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0");
    await settle();
    expect(
      await screen.findByText((_, element) => element?.textContent === `Dots & Boxes \u00b7 9\u00a0to\u00a07\u00a0\u00b7 ${day}`),
    ).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You take it.");
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).not.toHaveBeenCalled();
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("never stretches a pen", () => {
    handle.run = run();
    const { container } = render(game());
    expect(container.querySelector('[preserveAspectRatio="none"]')).toBeNull();
  });

  it("sends with a second tap on the picked target, and moves the pick with a tap elsewhere", async () => {
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    render(game());
    fireEvent.click(lineButton(4));
    expect(lineButton(4)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(lineButton(0));
    expect(lineButton(0)).toHaveAttribute("aria-pressed", "true");
    expect(lineButton(4)).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(lineButton(0));
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 0 }));
  });

  it("lands on the ended finish when the game was ended as you moved", async () => {
    handle.run = run();
    answer.mockImplementation(async () => {
      handle.error = "This activity has finished.";
      return null;
    });
    const { rerender } = render(game());
    fireEvent.click(lineButton(4));
    fireEvent.click(lineButton(4));
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("This activity has finished.");
    handle.run = run({ status: "completed", ended: true, completedAt: COMPLETED_AT, winner: null, turn: null });
    rerender(game());
    expect(screen.getAllByText("This game was ended. It won't count.")).toHaveLength(2);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Draw this line" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText("Your move.")).not.toBeInTheDocument();
  });

  it("holds a live finish for FINISH_HOLD_MS, and reduced motion goes straight to it", async () => {
    vi.useFakeTimers();
    motion.reduce = false;
    watchInk();
    const initialLines = Array.from(
      { length: 40 },
      (_, index): Participant | null => (index % 2 === 0 ? "me" : "them"),
    );
    initialLines[39] = null;
    const initialBoxes = Array.from({ length: 16 }, (_, index): Participant | null =>
      index < 8 ? "me" : index < 15 ? "them" : null,
    );
    const initialMoves = Array.from({ length: 39 }, (_, index) =>
      move(index % 2 === 0 ? "me" : "them", index),
    );
    const initial = run({
      lines: initialLines,
      boxes: initialBoxes,
      moves: initialMoves,
      score: { mine: 8, theirs: 7 },
      turn: "me",
    });
    handle.run = initial;
    const { rerender } = render(game());
    fireEvent.click(lineButton(39));
    fireEvent.click(lineButton(39));
    const landed = completed({
      lines: [...initialLines.slice(0, 39), "me"],
      boxes: [...initialBoxes.slice(0, 15), "me"],
      moves: [...initial.moves, move("me", 39, [15])],
      score: { mine: 9, theirs: 7 },
      turn: null,
      winner: "me",
    });
    handle.run = landed;
    answer.mockResolvedValue(landed);
    rerender(game());
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "The board" })).toBeInTheDocument();
    expect(inkCalls()).toHaveLength(1);
    await act(async () => vi.advanceTimersByTimeAsync(FINISH_HOLD_MS - 1));
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(1));
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();

    vi.useRealTimers();
    motion.reduce = true;
    handle.run = completed();
    rerender(game());
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
  });

  it("gives every line a padded target", () => {
    handle.run = run();
    const { container } = render(game());
    const polygons = Array.from(container.querySelectorAll<SVGPolygonElement>('polygon[role="button"]'));
    expect(polygons).toHaveLength(40);
    const points = polygons.map(pointsOf);
    for (const polygon of points) {
      expect(polygon).toHaveLength(4);
      const xs = polygon.map(([x]) => x);
      const ys = polygon.map(([, y]) => y);
      expect(Math.max(...xs) - Math.min(...xs)).toBe(54);
      expect(Math.max(...ys) - Math.min(...ys)).toBe(54);
    }
    for (let index = 0; index < points.length; index += 1) {
      for (let other = index + 1; other < points.length; other += 1) {
        expect(overlapsArea(points[index] ?? [], points[other] ?? [])).toBe(false);
      }
    }
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const centreX = 69 + 54 * column;
        const centreY = 69 + 54 * row;
        for (const [x, y] of [
          [centreX, centreY - 27],
          [centreX + 27, centreY],
          [centreX, centreY + 27],
          [centreX - 27, centreY],
        ]) {
          expect(points.filter((polygon) => containsPoint(polygon, x ?? 0, y ?? 0))).toHaveLength(1);
        }
      }
    }
  });

  it("draws the pick dashed at full opacity", () => {
    handle.run = run({ moves: [move("me", 0), move("them", 20)] });
    render(game());
    fireEvent.click(lineButton(4));
    const picked = document.querySelector<SVGPathElement>('path[stroke-dasharray="6 8"]');
    expect(picked).not.toBeNull();
    expect(picked).toHaveAttribute("stroke-dasharray", "6 8");
    expect(picked).not.toHaveAttribute("opacity");
    expect(Number(getComputedStyle(picked as SVGPathElement).opacity)).toBe(1);
  });
});
