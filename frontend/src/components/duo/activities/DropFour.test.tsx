import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { formatShortDate } from "@/lib/date";
import { initialsOf } from "@/lib/games/turns";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { newDuo } from "@/state/duo/model";
import type { DropFourRun, Duo, Participant, ProfileId, TurnMove } from "@/types";
import { DropFour } from "./DropFour";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: {
  run: DropFourRun | undefined;
  error: string | null;
  limit: null;
  busy: boolean;
} = { run: undefined, error: null, limit: null, busy: false };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, answer, end, restart }),
}));

const setStarter = vi.fn();
const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter, clock: COMPLETED_AT }) }));

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();

function move(by: Participant, at: number, madeAt = COMPLETED_AT): TurnMove {
  return { by, at, madeAt };
}

function emptyColumns(): Participant[][] {
  return Array.from({ length: 7 }, () => []);
}

function run(over: Partial<DropFourRun> = {}): DropFourRun {
  return {
    id: "run-1",
    kind: "drop_four",
    status: "inProgress",
    startedBy: "me",
    startedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    columns: emptyColumns(),
    moves: [],
    turn: "me",
    line: null,
    winner: null,
    ...over,
  };
}

function completed(over: Partial<DropFourRun> = {}): DropFourRun {
  const columns: Participant[][] = Array.from({ length: 7 }, (_, column) =>
    Array.from({ length: 6 }, (_, row) => ((column + row) % 2 === 0 ? "me" : "them")),
  );
  const moves = Array.from({ length: 42 }, (_, index) => move(index % 2 === 0 ? "me" : "them", index % 7));
  return run({
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    columns,
    moves,
    turn: null,
    line: [
      { column: 0, row: 0 },
      { column: 1, row: 0 },
      { column: 2, row: 0 },
      { column: 3, row: 0 },
    ],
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

const game = (over: Partial<ActivityScreenProps> = {}) => <DropFour {...props(over)} />;
const columnButton = (column: number, height = 0) =>
  screen.getByRole("button", { name: `Column ${column + 1}, ${height === 6 ? "full" : `${6 - height} free`}` });
const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');

let animateFrames: Keyframe[][] = [];
const originalAnimate = Element.prototype.animate;

function watchInk() {
  animateFrames = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: function animate(frames: Keyframe[] | PropertyIndexedKeyframes) {
      if (Array.isArray(frames)) animateFrames.push(frames);
      const animation = Object.create(null) as Animation;
      Object.assign(animation, { cancel() {}, finished: Promise.resolve(animation) });
      return animation;
    },
  });
}

function inkCalls() {
  return animateFrames.filter((frames) => frames.some((frame) => "strokeDashoffset" in frame));
}

async function settle() {
  await act(async () => {});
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
  if (originalAnimate) {
    Object.defineProperty(Element.prototype, "animate", {
      configurable: true,
      writable: true,
      value: originalAnimate,
    });
  } else {
    Reflect.deleteProperty(Element.prototype, "animate");
  }
});

describe("Drop Four screen", () => {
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
    handle.run = run();
    answer.mockImplementation(async () => {
      handle.error = "Couldn't connect.";
      return null;
    });
    const { rerender } = render(game());
    fireEvent.click(columnButton(2));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Drop it" })));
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
    const columns = emptyColumns();
    columns[0] = ["me", "them"];
    columns[4] = ["them"];
    handle.run = run({ columns, moves: [move("me", 0), move("them", 4), move("me", 4)], turn: "them" });
    const { container } = render(game());
    expect(columnButton(0, 2)).toBeInTheDocument();
    expect(columnButton(4, 1)).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Columns" }).querySelectorAll("button")).toHaveLength(7);
    const restoredInitials = Array.from(container.querySelectorAll("svg text"), (node) => node.textContent);
    expect(restoredInitials).toContain("S");
    expect(restoredInitials).toContain("K");
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(inkCalls()).toHaveLength(0);
    expect(container.querySelectorAll('circle[r="19"]')).toHaveLength(42);
    expect(document.querySelectorAll('path[stroke-width="3"]')).toHaveLength(42);
    expect(document.querySelectorAll('circle[r="17"]')).toHaveLength(42);
    expect(container.querySelectorAll("svg text")).toHaveLength(42);
  });

  it("animates only what arrives while you watch", () => {
    motion.reduce = false;
    watchInk();
    const previousColumns = emptyColumns();
    previousColumns[0] = ["me"];
    const previous = run({ columns: previousColumns, moves: [move("me", 0)], turn: "them" });
    handle.run = previous;
    const { rerender } = render(game());
    const nextColumns = emptyColumns();
    nextColumns[0] = ["me"];
    nextColumns[3] = ["them"];
    handle.run = run({ columns: nextColumns, moves: [...previous.moves, move("them", 3)], turn: "me" });
    rerender(game());
    expect(inkCalls()).toHaveLength(1);
  });

  it("sends one command for a double tap", async () => {
    let resolveAnswer: (value: DropFourRun | null) => void = () => undefined;
    answer.mockImplementation(() => new Promise<DropFourRun | null>((resolve) => (resolveAnswer = resolve)));
    handle.run = run();
    const view = render(game());
    fireEvent.click(columnButton(2));
    fireEvent.click(screen.getByRole("button", { name: "Drop it" }));
    fireEvent.click(screen.getByRole("button", { name: "Drop it" }));
    expect(answer).toHaveBeenCalledTimes(1);
    resolveAnswer(null);
    await settle();
    view.unmount();

    answer.mockClear();
    handle.run = run();
    render(game());
    fireEvent.click(columnButton(2));
    fireEvent.click(columnButton(2));
    fireEvent.click(columnButton(2));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith("m1", { type: "move", at: 2 });
    resolveAnswer(null);
    await settle();
  });

  it("drops a stale pick when its turn has passed", () => {
    handle.run = run();
    const { rerender } = render(game());
    fireEvent.click(columnButton(2));
    expect(columnButton(2)).toHaveAttribute("aria-pressed", "true");
    const columns = emptyColumns();
    columns[2] = ["me"];
    handle.run = run({ columns, moves: [move("me", 2)], turn: "them" });
    rerender(game());
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Drop it" })).toBeDisabled();
    expect(answer).not.toHaveBeenCalled();
  });

  it("announces each move and the finish in a live region there from the start", async () => {
    handle.run = undefined;
    const { container, rerender } = render(game());
    const region = liveRegion(container);
    expect(region).not.toBeNull();
    expect(region).toBeEmptyDOMElement();
    const first = run();
    handle.run = first;
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toBeEmptyDOMElement();
    handle.run = run({ columns: [["them"], [], [], [], [], [], []], moves: [move("them", 0)], turn: "me" });
    rerender(game());
    await waitFor(() => expect(region).toHaveTextContent("Kavya dropped into column 1."));
    handle.run = completed({ winner: "them" });
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("Kavya takes it.");
  });

  it("moves with the arrow keys, acts with Enter or Space, one tab stop", async () => {
    handle.run = run();
    render(game());
    const first = columnButton(0);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = columnButton(1);
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(second, { key: "ArrowDown" });
    expect(second).toHaveFocus();
    expect(screen.getAllByRole("button").filter((button) => button.getAttribute("tabindex") === "0" && button.closest('[aria-label="The board"]'))).toHaveLength(1);

    const target = columnButton(3);
    target.focus();
    fireEvent.keyDown(target, { key: " " });
    fireEvent.click(target);
    expect(target).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(target, { key: " " });
    fireEvent.click(target);
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m1", { type: "move", at: 3 }));
  });

  it("words the wait truthfully, with her real name", () => {
    handle.run = run({ turn: "me" });
    let view = render(game({ live: true }));
    expect(screen.getByText("Your move.")).toBeInTheDocument();
    view.unmount();

    view = render(game({ live: false }));
    expect(screen.getByText("You go first. Kavya sees your move next time they're here.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ moves: [move("them", 4, COMPLETED_AT - 4 * 60_000)], turn: "me" });
    view = render(game({ live: false }));
    expect(screen.getByText("Your move.")).toBeInTheDocument();
    expect(screen.getByText("Kavya played 4m ago. They'll see your move next time they're here.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ moves: [move("me", 0)], turn: "them" });
    view = render(game({ live: false }));
    expect(screen.getByText("Your move is in.")).toBeInTheDocument();
    expect(screen.getByText("Kavya plays theirs whenever they're next here.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ turn: "them" });
    view = render(game({ live: false }));
    expect(screen.getByText("Kavya's move.")).toBeInTheDocument();
    expect(screen.getByText("Kavya hasn't played yet. They go first.")).toBeInTheDocument();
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
    const columns = emptyColumns();
    columns[0] = ["me"];
    columns[1] = ["me"];
    columns[2] = ["me"];
    columns[3] = ["me"];
    handle.run = completed({ columns, winner: "them" });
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
    expect(await screen.findByText((_, element) => element?.textContent === `Drop Four\u00a0· ${day}`)).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You take it.");
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).not.toHaveBeenCalled();
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();

    handle.run = completed({ winner: "draw", line: null });
    const draw = render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.getByText("A draw")).toBeInTheDocument();
    draw.unmount();
  });

  it("never stretches a pen", () => {
    handle.run = run();
    const { container } = render(game());
    expect(container.querySelector('[preserveAspectRatio="none"]')).toBeNull();
  });

  it("sends with a second tap on the picked target, and moves the pick with a tap elsewhere", async () => {
    handle.run = run();
    render(game());
    fireEvent.click(columnButton(2));
    expect(columnButton(2)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(columnButton(4));
    expect(columnButton(4)).toHaveAttribute("aria-pressed", "true");
    expect(columnButton(2)).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(columnButton(4));
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m1", { type: "move", at: 4 }));
  });

  it("lands on the ended finish when the game was ended as you moved", async () => {
    handle.run = run();
    answer.mockImplementation(async () => {
      handle.error = "This activity has finished.";
      return null;
    });
    const { rerender } = render(game());
    fireEvent.click(columnButton(2));
    fireEvent.click(columnButton(2));
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("This activity has finished.");
    handle.run = run({ status: "completed", ended: true, completedAt: COMPLETED_AT, winner: null, turn: null });
    rerender(game());
    expect(screen.getAllByText("This game was ended. It won't count.")).toHaveLength(2);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Drop it" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText("Your move.")).not.toBeInTheDocument();
  });

  it("holds a live finish for FINISH_HOLD_MS, and reduced motion goes straight to it", async () => {
    vi.useFakeTimers();
    motion.reduce = false;
    watchInk();
    const columns: Participant[][] = [["me"], ["me"], ["me"], [], [], [], ["them", "them", "them"]];
    const initial = run({
      columns,
      moves: [move("me", 0), move("them", 6), move("me", 1), move("them", 6), move("me", 2), move("them", 6)],
      turn: "me",
    });
    handle.run = initial;
    const { rerender } = render(game());
    fireEvent.click(columnButton(3));
    fireEvent.click(columnButton(3));
    const wonColumns: Participant[][] = [["me"], ["me"], ["me"], ["me"], [], [], ["them", "them", "them"]];
    const landed = run({
      status: "completed",
      completedAt: COMPLETED_AT,
      columns: wonColumns,
      moves: [...initial.moves, move("me", 3)],
      turn: null,
      line: [
        { column: 0, row: 0 },
        { column: 1, row: 0 },
        { column: 2, row: 0 },
        { column: 3, row: 0 },
      ],
      winner: "me",
    });
    handle.run = landed;
    answer.mockResolvedValue(landed);
    rerender(game());
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "The board" })).toBeInTheDocument();
    expect(inkCalls()).toHaveLength(2);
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

  it("puts an initial on every disc", () => {
    const mine = initialsOf("Shashank", "Kavya").mine;
    const theirs = initialsOf("Shashank", "Kavya").theirs;
    const columns: Participant[][] = Array.from({ length: 7 }, (_, column) =>
      Array.from({ length: 6 }, (_, row) => ((column + row) % 2 === 0 ? "me" : "them")),
    );
    handle.run = completed({ columns });
    const { container } = render(game());
    const initials = Array.from(container.querySelectorAll("text"), (node) => node.textContent);
    expect(initials).toHaveLength(42);
    expect(initials).toEqual(columns.flatMap((column) => column.map((owner) => (owner === "me" ? mine : theirs))));
    // Ink on your rani disc (5.1:1); dark rani on rani would be about 1.8:1.
    const mineInitial = container.querySelector('text[fill="hsl(var(--ink))"]');
    expect(container.querySelector('text[fill="hsl(var(--primary-ink))"]')).toBeNull();
    const theirInitial = container.querySelector('text[fill="hsl(var(--paper))"]');
    expect(mineInitial).not.toBeNull();
    expect(theirInitial).not.toBeNull();
  });

  it("shows You once when the viewer's initial is You", () => {
    handle.run = run();
    render(
      game({
        me: { role: "me", name: "Shanaya", photo: undefined },
        partner: { role: "them", name: "Shashank", photo: undefined },
      }),
    );
    const legend = screen.getByRole("group", { name: "Players" });
    expect(legend.firstElementChild?.textContent).toBe("You");
    expect(legend.firstElementChild?.querySelector("b")).toBeNull();
  });

  it("keeps a long name from running into your initial: yours never shrinks, theirs truncates", () => {
    handle.run = run();
    render(game({ partner: { role: "them", name: "Bob Kapoorswaminathan", photo: undefined } }));
    const legend = screen.getByRole("group", { name: "Players" });
    expect(legend.firstElementChild).toHaveClass("shrink-0");
    expect(screen.getByText("Bob Kapoorswaminathan")).toHaveClass("min-w-0", "truncate");
    expect(legend.lastElementChild?.querySelector("b")).toHaveClass("shrink-0");
  });

  it("shows the picked column's ghost disc and three ticks", () => {
    handle.run = run();
    const { container } = render(game());
    fireEvent.click(columnButton(2));
    expect(container.querySelector('circle[cx="120"][cy="36"][r="17"]')).not.toBeNull();
    expect(container.querySelector('path[d="M108 4v8M120 4v8M132 4v8"]')).not.toBeNull();
  });
});
