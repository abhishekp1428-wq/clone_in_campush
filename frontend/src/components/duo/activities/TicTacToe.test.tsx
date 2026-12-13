import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { formatShortDate } from "@/lib/date";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, TicTacToeRun, TurnMove } from "@/types";
import { TicTacToe } from "./TicTacToe";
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
  run: TicTacToeRun | undefined;
  error: string | null;
  limit: null;
  busy: boolean;
} = { run: undefined, error: null, limit: null, busy: false };
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter, clock: COMPLETED_AT }) }));

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();
const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");

function move(by: TurnMove["by"], at: number): TurnMove {
  return { by, at, madeAt: COMPLETED_AT };
}

function run(over: Partial<TicTacToeRun> = {}): TicTacToeRun {
  return {
    id: "run-1",
    kind: "tic_tac_toe",
    status: "inProgress",
    startedBy: "me",
    startedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    mark: "x",
    board: Array(9).fill(null),
    moves: [],
    turn: "me",
    line: null,
    winner: null,
    ...over,
  };
}

function completed(over: Partial<TicTacToeRun> = {}): TicTacToeRun {
  return run({
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    turn: null,
    winner: "me",
    line: [0, 1, 2],
    board: ["me", "me", "me", null, null, null, null, null, null],
    moves: [move("me", 0), move("them", 4), move("me", 1), move("them", 3), move("me", 2)],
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

const game = (over: Partial<ActivityScreenProps> = {}) => <TicTacToe {...props(over)} />;
const cell = (index: number) => screen.getByRole("button", { name: new RegExp(`Row ${Math.floor(index / 3) + 1}, column ${(index % 3) + 1}`) });
const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');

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

describe("Tic-tac-toe screen", () => {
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
    fireEvent.click(cell(4));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Play here" })));
    rerender(game());
    const alert = screen.getByRole("alert");
    expect(alert.tagName).toBe("P");
    expect(alert).toHaveClass("text-center");
    expect(alert).toHaveTextContent("Couldn't connect.");
    expect(alert.closest('[class*="ring-"] , [class*="border"]')).toBeNull();
  });

  it("shows a failed End game in every phase that offers it", async () => {
    for (const turn of ["me", "them"] as const) {
      handle.run = run({ turn });
      handle.error = null;
      end.mockImplementationOnce(async () => {
        handle.error = "Couldn't end the game.";
        return null;
      });
      const view = render(game());
      fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      await waitFor(() => expect(end).toHaveBeenCalledTimes(turn === "me" ? 1 : 2));
      view.rerender(game());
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
      board: ["me", null, null, null, "them", null, null, null, null],
      moves: [move("me", 0), move("them", 4)],
    });
    render(game());
    expect(screen.getByRole("button", { name: "Row 1, column 1, your X" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Row 2, column 2, Kavya's O" })).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(inkCalls()).toHaveLength(0);
  });

  it("animates only what arrives while you watch", () => {
    motion.reduce = false;
    watchInk();
    handle.run = run({
      board: [null, null, null, "me", "them", null, null, null, null],
      moves: [move("me", 3), move("them", 4)],
    });
    const { rerender } = render(game());
    handle.run = run({
      board: [null, null, null, "me", "them", "me", null, null, null],
      moves: [move("me", 3), move("them", 4), move("me", 5)],
      turn: "them",
    });
    rerender(game());
    expect(inkCalls()).toHaveLength(1);
  });

  it("sends one command for a double tap", async () => {
    const pending: {
      resolve: (value: TicTacToeRun | PromiseLike<TicTacToeRun | null> | null) => void;
    } = {
      resolve: (_value: TicTacToeRun | PromiseLike<TicTacToeRun | null> | null) => undefined,
    };
    answer.mockImplementation(() => new Promise<TicTacToeRun | null>((done) => (pending.resolve = done)));
    handle.run = run({ moves: [move("me", 0), move("them", 4)] });
    const view = render(game());
    fireEvent.click(cell(4));
    fireEvent.click(screen.getByRole("button", { name: "Play here" }));
    fireEvent.click(screen.getByRole("button", { name: "Play here" }));
    expect(answer).toHaveBeenCalledTimes(1);
    pending.resolve?.(null);
    await settle();
    view.unmount();

    answer.mockClear();
    handle.run = run({ moves: [move("me", 0), move("them", 4)] });
    render(game());
    fireEvent.click(cell(4));
    fireEvent.click(cell(4));
    fireEvent.click(cell(4));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 4 });
    pending.resolve?.(null);
    await settle();
  });

  it("drops a stale pick when its turn has passed", () => {
    handle.run = run({ moves: [move("me", 0), move("them", 4)] });
    const { rerender } = render(game());
    fireEvent.click(cell(0));
    expect(cell(0)).toHaveAttribute("aria-pressed", "true");
    handle.run = run({
      board: ["me", null, null, null, "them", null, null, null, "me"],
      moves: [move("me", 0), move("them", 4), move("me", 8)],
      turn: "them",
    });
    rerender(game());
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Play here" })).toBeDisabled();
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
      board: [null, null, null, null, "them", null, null, null, null],
      moves: [move("them", 4)],
    });
    rerender(game());
    await waitFor(() => expect(region).toHaveTextContent("Kavya took the middle."));
    handle.run = completed({ winner: "them" });
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("Kavya takes it.");
  });

  it("moves with the arrow keys, acts with Enter or Space, one tab stop", async () => {
    handle.run = run({ moves: [move("me", 0), move("them", 4)] });
    render(game());
    const first = screen.getByRole("button", { name: "Row 1, column 1, empty" });
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    const second = screen.getByRole("button", { name: "Row 1, column 2, empty" });
    fireEvent.keyDown(second, { key: "ArrowDown" });
    const middle = screen.getByRole("button", { name: "Row 2, column 2, empty" });
    expect(middle).toHaveFocus();
    expect(screen.getAllByRole("button").filter((button) => button.getAttribute("tabindex") === "0" && button.closest('[aria-label="The board"]'))).toHaveLength(1);
    fireEvent.keyDown(middle, { key: "Enter" });
    expect(middle).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(middle, { key: "Enter" });
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 4 }));
  });

  it("words the wait truthfully, with her real name", () => {
    handle.run = run({ turn: "them" });
    let view = render(game({ live: true }));
    expect(screen.getByText("Kavya's move.")).toBeInTheDocument();
    expect(screen.getByText("Kavya is choosing…")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ turn: "them", moves: [move("me", 0)] });
    view = render(game({ live: false }));
    expect(screen.getByText("Your move is in.")).toBeInTheDocument();
    expect(screen.getByText("Kavya plays theirs whenever they're next here.")).toBeInTheDocument();
    view.unmount();

    handle.run = run({ turn: "them" });
    view = render(game({ live: false }));
    expect(screen.getByText("Kavya's move.")).toBeInTheDocument();
    expect(screen.getByText("Kavya hasn't played yet. They go first.")).toBeInTheDocument();
    view.unmount();

    view = render(game({ live: true }));
    view.rerender(game({ live: false }));
    expect(screen.getByText("Kavya stepped away.")).toBeInTheDocument();
    expect(screen.getByText("The game is saved.")).toBeInTheDocument();
  });

  it("uses the shared turn line: rani only on your turn, the presence dot in the sentence", () => {
    handle.run = run({ turn: "them" });
    const view = render(game({ live: true }));
    expect(screen.getByText("Kavya's move.")).not.toHaveClass("text-primary-ink");
    expect(screen.getByText("Kavya is choosing…").querySelector("i[aria-hidden]")).toHaveClass("bg-success");
    view.unmount();

    handle.run = run({ turn: "me" });
    render(game({ live: true }));
    expect(screen.getByText("Your move.")).toHaveClass("text-primary-ink");
  });

  it("shows the server's result, never its own", () => {
    handle.run = completed({
      board: ["me", "me", "me", null, null, null, null, null, null],
      winner: "them",
      line: [3, 4, 5],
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
    expect(await screen.findByText((_, element) => element?.textContent === `Tic-tac-toe\u00a0· ${day}`)).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You take it.");
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).not.toHaveBeenCalled();
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("finishes a draw without a winner", async () => {
    handle.run = completed({ winner: "draw", line: null, board: Array(9).fill("me") });
    render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.getByText("A draw")).toBeInTheDocument();
    const day = formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0");
    await settle();
    expect(await screen.findByText((_, element) => element?.textContent === `Tic-tac-toe\u00a0· ${day}`)).toBeInTheDocument();
  });

  it("never stretches a pen", () => {
    handle.run = run();
    const { container } = render(game());
    expect(container.querySelector('[preserveAspectRatio="none"]')).toBeNull();
  });

  it("sends with a second tap on the picked target, and moves the pick with a tap elsewhere", async () => {
    handle.run = run({ moves: [move("me", 0), move("them", 4)] });
    render(game());
    fireEvent.click(cell(4));
    expect(cell(4)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cell(0));
    expect(cell(0)).toHaveAttribute("aria-pressed", "true");
    expect(cell(4)).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(cell(0));
    await waitFor(() => expect(answer).toHaveBeenCalledWith("m3", { type: "move", at: 0 }));
  });

  it("lands on the ended finish when the game was ended as you moved", async () => {
    handle.run = run();
    answer.mockImplementation(async () => {
      handle.error = "This activity has finished.";
      return null;
    });
    const { rerender } = render(game());
    fireEvent.click(cell(4));
    fireEvent.click(cell(4));
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("This activity has finished.");
    handle.run = run({ status: "completed", ended: true, completedAt: COMPLETED_AT, winner: null, turn: null });
    rerender(game());
    expect(screen.getAllByText("This game was ended. It won't count.")).toHaveLength(2);
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Play here" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText("Your move.")).not.toBeInTheDocument();
  });

  it("holds a live finish for FINISH_HOLD_MS, and reduced motion goes straight to it", async () => {
    vi.useFakeTimers();
    motion.reduce = false;
    watchInk();
    handle.run = run({
      board: [null, null, null, "me", "them", null, null, null, null],
      moves: [move("me", 3), move("them", 4)],
    });
    const { rerender, container } = render(game());
    const last = cell(5);
    fireEvent.click(last);
    fireEvent.click(last);
    const landed = completed({
      board: [null, null, null, "me", "them", "me", null, null, null],
      moves: [move("me", 3), move("them", 4), move("me", 5)],
      line: [3, 4, 5],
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
    // The move was read out during the hold; the finish says only the result.
    expect(liveRegion(container)?.textContent).toBe("You take it.");

    vi.useRealTimers();
    motion.reduce = true;
    handle.run = completed();
    rerender(game());
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
  });

  it("keeps the targets steady while a move sends: no flicker to disabled", () => {
    handle.run = run();
    handle.busy = true;
    render(game());
    expect(cell(0)).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(cell(0));
    // A tap while sending picks nothing.
    expect(cell(0)).toHaveAttribute("aria-pressed", "false");
  });

  it("shows your mark in the header aside", () => {
    handle.run = run({ mark: "o" });
    render(game());
    expect(screen.getByText("You're O")).toBeInTheDocument();
  });
});
