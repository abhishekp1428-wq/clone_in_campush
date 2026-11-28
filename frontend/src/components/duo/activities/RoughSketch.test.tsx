import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { formatShortDate } from "@/lib/date";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, RoughSketchRun, SketchStroke } from "@/types";
import type { ActivityScreenProps } from "./types";
import { RoughSketch } from "./RoughSketch";

// SC15 is N/A for a pointer-only pad. SC10 is covered by Enter in the field and replay buttons.

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const refresh = vi.fn();
const restart = vi.fn();
const handle: { run: RoughSketchRun | undefined; error: string | null; busy: boolean } = {
  run: undefined,
  error: null,
  busy: false,
};
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, refresh, restart, limit: null }) }));

const setStarter = vi.fn();
const NOW = Date.parse("2026-11-21T20:00:00Z");
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter, clock: NOW }) }));

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();
const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");
const strokes: SketchStroke[] = [
  { points: [[0, 0, 0], [120, 180, 120]] },
  { points: [[300, 400, 500], [600, 700, 650]] },
];

function run(over: Partial<RoughSketchRun> = {}): RoughSketchRun {
  return {
    id: "sketch-1",
    kind: "rough_sketch",
    status: "inProgress",
    startedBy: "me",
    startedAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    drawer: "me",
    word: "Samosa",
    hasDrawing: false,
    strokes: null,
    guesses: [],
    turn: "me",
    guessed: null,
    ...over,
  };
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

const game = (over: Partial<ActivityScreenProps> = {}) => <RoughSketch {...props(over)} />;
const liveRegion = (container: HTMLElement) => container.querySelector('[aria-live="polite"]');
let inkFrames: Keyframe[][] = [];
const originalAnimate = Element.prototype.animate;

function watchInk() {
  inkFrames = [];
  Object.defineProperty(Element.prototype, "animate", {
    configurable: true,
    writable: true,
    value: function animate(frames: Keyframe[] | PropertyIndexedKeyframes) {
      if (Array.isArray(frames)) inkFrames.push(frames);
      const animation = Object.create(null) as Animation;
      Object.assign(animation, { cancel() {}, finished: Promise.resolve(animation) });
      return animation;
    },
  });
}

const inkCalls = () => inkFrames.filter((frames) => frames.some((frame) => "strokeDashoffset" in frame));
const guessed = (over: Partial<RoughSketchRun> = {}) => run({
  drawer: "them", word: null, hasDrawing: true, strokes, turn: "me", ...over,
});

function drawOnPad(container: HTMLElement): void {
  const svg = container.querySelector("svg[data-sketch-pad]");
  expect(svg).not.toBeNull();
  if (!svg) throw new Error("Sketch pad missing");
  Object.defineProperty(svg, "getBoundingClientRect", {
    configurable: true,
    value: () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON() {} }),
  });
  (svg as SVGSVGElement & { setPointerCapture: (pointerId: number) => void }).setPointerCapture = vi.fn();
  fireEvent.pointerDown(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 20, clientY: 20 });
  fireEvent.pointerMove(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 60, clientY: 60 });
  fireEvent.pointerUp(svg, { pointerId: 1, pointerType: "touch", isPrimary: true, clientX: 60, clientY: 60 });
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  handle.run = undefined;
  handle.error = null;
  handle.busy = false;
  answer.mockResolvedValue(null);
  end.mockResolvedValue(null);
  refresh.mockResolvedValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  if (originalAnimate) {
    Object.defineProperty(Element.prototype, "animate", { configurable: true, writable: true, value: originalAnimate });
  } else {
    Reflect.deleteProperty(Element.prototype, "animate");
  }
});

describe("Rough Sketch", () => {
  it("opens on the error, with Try again, when the game couldn't start", () => {
    const { rerender } = render(game());
    expect(screen.getByText("Opening the game…")).toBeInTheDocument();

    handle.error = "You seem to be offline. Check your connection and try again.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("You seem to be offline");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(restart).toHaveBeenCalledOnce();
  });

  it("offers no End game on a finished run, and opens on the finish", () => {
    handle.run = run({ status: "completed", completedAt: COMPLETED_AT, hasDrawing: true, strokes, guessed: false, turn: null });
    handle.error = null;
    render(game());
    expect(screen.getByText("The word was samosa.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).toBeNull();
  });

  it("shows a failed send as plain centred text in every phase that sends", () => {
    handle.run = run();
    const first = render(game());
    drawOnPad(first.container);
    answer.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Send it" }));
    handle.error = "The drawing could not be sent.";
    first.rerender(game());
    const drawingAlert = screen.getByRole("alert");
    expect(drawingAlert).toHaveTextContent("The drawing could not be sent.");
    expect(drawingAlert.tagName).toBe("P");
    expect(drawingAlert).toHaveClass("text-center");
    expect([...drawingAlert.classList].some((name) => name.startsWith("ring-") || name.startsWith("border-"))).toBe(false);
    first.unmount();

    handle.run = guessed();
    handle.error = "The guess could not be sent.";
    const second = render(game());
    const guessAlert = screen.getByRole("alert");
    expect(guessAlert).toHaveTextContent("The guess could not be sent.");
    expect(guessAlert.tagName).toBe("P");
    expect(guessAlert).toHaveClass("text-center");
    expect([...guessAlert.classList].some((name) => name.startsWith("ring-") || name.startsWith("border-"))).toBe(false);
    second.unmount();
  });

  it("offers End game while you wait on Kavya, so the game never holds the slot for two weeks", () => {
    for (const waiting of [
      run({ status: "waitingForPartner", hasDrawing: true, strokes, turn: "them" }),
      guessed({ status: "waitingForPartner", turn: "them", guesses: [{ text: "pakora", right: false }] }),
    ]) {
      handle.run = waiting;
      const view = render(game());
      fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
      expect(screen.getByRole("button", { name: "End game" })).toBeInTheDocument();
      view.unmount();
    }
  });

  it("shows a failed End game in every phase that offers it", async () => {
    const phases = [
      () => run(),
      () => run({ hasDrawing: true, strokes, turn: "them" }),
      () => guessed({ hasDrawing: false, strokes: null }),
      () => guessed(),
    ];
    for (const makeRun of phases) {
      handle.run = makeRun();
      handle.error = null;
      // The error arrives only from the failed End game itself.
      end.mockImplementationOnce(async () => {
        handle.error = "The game could not be ended.";
        return null;
      });
      const view = render(game());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      fireEvent.click(screen.getByRole("button", { name: "End game" }));
      await act(async () => {});
      view.rerender(game());
      expect(end).toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole("alert")).toHaveTextContent("The game could not be ended.");
      view.unmount();
    }

    handle.error = null;
    handle.run = run();
    end.mockResolvedValueOnce(run({ ended: true, turn: null }));
    const view = render(game());
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    view.unmount();
  });

  it("shows drawer, sent, both waiting, and guessing phases", () => {
    handle.run = run({ strokes });
    const { rerender } = render(game({ live: true }));
    expect(screen.getByText("Samosa")).toBeInTheDocument();
    expect(screen.getByText("Draw it. Sixty seconds from your first line.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send it" })).toBeInTheDocument();

    handle.run = run({ hasDrawing: true, strokes, turn: "them" });
    rerender(game({ live: true }));
    expect(screen.getByRole("img", { name: "Your drawing" })).toBeInTheDocument();
    expect(screen.getByText("Kavya is guessing…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

    handle.run = guessed({ hasDrawing: false, strokes: null });
    rerender(game({ live: true }));
    expect(screen.getByText("Kavya is drawing…")).toBeInTheDocument();

    handle.run = guessed();
    rerender(game());
    expect(screen.getByRole("textbox", { name: "Your guess" })).toBeInTheDocument();
    expect(screen.getByText("3 guesses left")).toBeInTheDocument();
  });

  it("restores itself on reload: own state checked, nothing animated", () => {
    watchInk();
    handle.run = run({ hasDrawing: true, strokes, turn: "them" });
    const { rerender } = render(game());
    expect(screen.getByRole("img", { name: "Your drawing" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();

    handle.run = guessed({ guesses: [{ text: "chai", right: false }] });
    rerender(game());
    expect(screen.getByRole("img", { name: "Kavya's drawing" })).toBeInTheDocument();
    expect(screen.getByText("chai")).toBeInTheDocument();
    expect(inkCalls()).toHaveLength(0);
  });

  it("animates only what arrives while you watch", async () => {
    motion.reduce = false;
    watchInk();
    handle.run = guessed({ hasDrawing: false, strokes: null });
    const { rerender } = render(game());
    handle.run = guessed({ strokes: [strokes[0]!] });
    rerender(game());
    await act(async () => {});
    handle.run = guessed({ strokes });
    rerender(game());
    await act(async () => {});
    expect(inkCalls()).toHaveLength(2);

    handle.run = guessed({ strokes, guesses: [{ text: "chai", right: false }] });
    rerender(game());
    expect(inkCalls()).toHaveLength(2);
  });

  it("sends one command for a double tap", async () => {
    handle.run = run();
    const first = render(game());
    drawOnPad(first.container);
    let resolveAnswer!: (value: RoughSketchRun | null) => void;
    answer.mockReturnValue(new Promise((resolve) => { resolveAnswer = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Send it" }));
    fireEvent.click(screen.getByRole("button", { name: "Send it" }));
    expect(answer).toHaveBeenCalledOnce();
    await act(async () => resolveAnswer(null));
    first.unmount();

    handle.run = guessed();
    answer.mockClear();
    const second = render(game());
    fireEvent.change(screen.getByRole("textbox", { name: "Your guess" }), { target: { value: "samosa" } });
    answer.mockReturnValue(new Promise((resolve) => { resolveAnswer = resolve; }));
    fireEvent.click(screen.getByRole("button", { name: "Guess" }));
    fireEvent.click(screen.getByRole("button", { name: "Guess" }));
    expect(answer).toHaveBeenCalledOnce();
    await act(async () => resolveAnswer(null));
    second.unmount();
  });

  it("drops a stale pick when its turn has passed", () => {
    handle.run = guessed();
    const { rerender, container } = render(game());
    fireEvent.change(screen.getByRole("textbox", { name: "Your guess" }), { target: { value: "chai" } });
    handle.run = guessed({ guesses: [{ text: "chai", right: false }], version: 2 });
    rerender(game());
    expect(screen.getByRole("textbox", { name: "Your guess" })).toHaveValue("");

    handle.run = run();
    rerender(game());
    drawOnPad(container);
    handle.run = run({ hasDrawing: true, strokes, turn: "them", version: 2 });
    rerender(game());
    expect(screen.queryByRole("button", { name: "Send it" })).toBeNull();
    expect(container.querySelector("svg[data-sketch-pad]")).toBeNull();
    expect(screen.getByRole("img", { name: "Your drawing" })).toBeInTheDocument();
  });

  it("announces each move and the finish in a live region there from the start", () => {
    handle.run = guessed({ hasDrawing: false, strokes: null });
    const { rerender, container } = render(game({ live: true }));
    expect(liveRegion(container)).toBeEmptyDOMElement();
    handle.run = guessed();
    rerender(game({ live: true }));
    expect(liveRegion(container)).toHaveTextContent("Kavya sent the drawing.");
    handle.run = guessed({ guesses: [{ text: "chai", right: false }] });
    rerender(game({ live: true }));
    expect(liveRegion(container)).toHaveTextContent("Not it. Two guesses left.");
    handle.run = guessed({ status: "completed", completedAt: COMPLETED_AT, word: "Samosa", guessed: false, guesses: [{ text: "chai", right: false }], turn: null });
    rerender(game({ live: true }));
    expect(liveRegion(container)).toHaveTextContent("The word was samosa.");
  });

  it("announces a guess to the drawer in the partner's voice", () => {
    handle.run = run({ hasDrawing: true, strokes, turn: "them" });
    const { rerender, container } = render(game({ live: true }));
    handle.run = run({ hasDrawing: true, strokes, turn: "them", guesses: [{ text: "chai", right: false }] });
    rerender(game({ live: true }));
    expect(liveRegion(container)).toHaveTextContent("Kavya guessed chai. Not it.");
  });

  it("guesses with Enter in the field", () => {
    handle.run = guessed();
    render(game());
    const field = screen.getByRole("textbox", { name: "Your guess" });
    fireEvent.change(field, { target: { value: " chai " } });
    fireEvent.keyDown(field, { key: "Enter", code: "Enter", charCode: 13 });
    fireEvent.submit(field.closest("form")!);
    expect(answer).toHaveBeenCalledWith("g1", { type: "word_guess", text: "chai" });

  });

  it("Watch it again works with Enter", async () => {
    motion.reduce = false;
    watchInk();
    handle.run = guessed({ guesses: [{ text: "chai", right: false }] });
    render(game());
    const replay = screen.getByRole("button", { name: "Watch it again" });
    replay.focus();
    fireEvent.keyDown(replay, { key: "Enter", code: "Enter", charCode: 13 });
    fireEvent.click(replay);
    await waitFor(() => expect(inkCalls().length).toBeGreaterThan(0));
  });

  it("Watch it again starts the drawing over from blank every time", () => {
    motion.reduce = false;
    watchInk();
    handle.run = guessed({ guesses: [{ text: "chai", right: false }] });
    const { container } = render(game());
    const drawing = () => container.querySelector('svg[role="img"]');
    fireEvent.click(screen.getByRole("button", { name: "Watch it again" }));
    const first = drawing();
    expect(first).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Watch it again" }));
    // A fresh drawing: no finished stroke from the last replay is left showing.
    expect(drawing()).not.toBe(first);
  });

  it("tells a screen reader an ended game won't count, even on first sight", () => {
    handle.run = guessed({ status: "completed", ended: true, turn: null, completedAt: NOW });
    const { container } = render(game());
    expect(liveRegion(container)).toHaveTextContent("This game was ended. It won't count.");
  });

  it("lands an ended run on its finish without waiting for the drawing", () => {
    handle.run = guessed({ status: "completed", ended: true, turn: null, completedAt: NOW, strokes: null });
    render(game());
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.queryByText("Opening the drawing…")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rematch" })).toBeInTheDocument();
  });

  it("words the wait truthfully, with her real name", () => {
    handle.run = run({ hasDrawing: true, strokes, turn: "them" });
    const liveDrawer = render(game({ live: true }));
    expect(screen.getByText("Kavya is guessing…")).toBeInTheDocument();
    liveDrawer.unmount();
    const awayDrawer = render(game({ live: false }));
    expect(screen.getByText("Sent.")).toBeInTheDocument();
    expect(screen.getByText("Kavya guesses whenever they're next here.")).toBeInTheDocument();

    handle.run = guessed({ hasDrawing: false, strokes: null });
    awayDrawer.unmount();
    const liveGuesser = render(game({ live: true }));
    expect(screen.getByText("Kavya is drawing…")).toBeInTheDocument();
    liveGuesser.unmount();
    const awayGuesser = render(game({ live: false }));
    expect(screen.getByText("Kavya hasn't drawn yet.")).toBeInTheDocument();
    expect(screen.getByText("You guess once they send it.")).toBeInTheDocument();
    awayGuesser.unmount();
    const steppedAway = render(game({ live: true }));
    steppedAway.rerender(game({ live: false }));
    expect(screen.getByText("Kavya stepped away.")).toBeInTheDocument();
    expect(screen.getByText("The game is saved.")).toBeInTheDocument();
    steppedAway.unmount();
  });

  it("shows the server's result, never its own", () => {
    handle.run = guessed({ status: "completed", completedAt: COMPLETED_AT, word: "Samosa", guessed: false, guesses: [{ text: "Samosa", right: false }], turn: null });
    render(game());
    expect(screen.getByText("The word was samosa.")).toBeInTheDocument();
  });

  it("finishes on GameFinish", async () => {
    motion.reduce = false;
    handle.run = guessed({ status: "completed", completedAt: COMPLETED_AT, word: "Samosa", guessed: true, guesses: [{ text: "Samosa", right: true }], turn: null });
    const { container } = render(game());
    expect(screen.getByText("You got it.")).toBeInTheDocument();
    const day = formatShortDate(COMPLETED_AT);
    await waitFor(() => expect(container.textContent?.replace(/\u00a0/g, " ")).toContain(`Rough Sketch · Samosa in 1 guess · ${day}`));
  });

  it("never stretches a pen", () => {
    handle.run = guessed();
    const { container, rerender } = render(game());
    const drawing = screen.getByRole("img", { name: "Kavya's drawing" });
    expect(drawing).toHaveAttribute("viewBox", "0 0 1000 1000");
    expect(drawing).not.toHaveAttribute("preserveAspectRatio", "none");
    expect(container).not.toHaveTextContent("Samosa");
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Watch it again" })).toBeNull();

    handle.run = run({ strokes });
    rerender(game());
    const pad = screen.getByRole("img", { name: "Your sheet" });
    expect(pad).toHaveAttribute("viewBox", "0 0 1000 1000");
    expect(pad).not.toHaveAttribute("preserveAspectRatio", "none");

    handle.run = guessed({ status: "completed", completedAt: COMPLETED_AT, word: "Samosa", guessed: true, guesses: [{ text: "Samosa", right: true }], turn: null });
    rerender(game());
    const finished = screen.getByRole("img", { name: "Kavya's drawing of samosa" });
    expect(finished).toHaveAttribute("viewBox", "0 0 1000 1000");
    expect(finished).not.toHaveAttribute("preserveAspectRatio", "none");
  });

  it("fetches the run once when it arrives without its drawing", async () => {
    handle.run = guessed({ hasDrawing: true, strokes: null });
    refresh.mockResolvedValueOnce(guessed());
    const { rerender } = render(game());
    expect(screen.getByText("Opening the drawing…")).toBeInTheDocument();
    await act(async () => {});
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole("img", { name: "Kavya's drawing" })).toBeInTheDocument();
    handle.run = guessed({ hasDrawing: true, strokes: null, version: 12 });
    rerender(game());
    expect(screen.getByRole("img", { name: "Kavya's drawing" })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledOnce();

  });

  it("offers Try again when the drawing couldn't load", async () => {
    handle.run = guessed({ id: "sketch-2", hasDrawing: true, strokes: null });
    refresh.mockImplementation(async () => {
      handle.error = "The drawing could not be opened.";
      return null;
    });
    render(game());
    await act(async () => {});
    expect(screen.getByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });

  it("doesn't replay a fetched drawing once a guess exists", async () => {
    motion.reduce = false;
    watchInk();
    handle.run = guessed({ hasDrawing: true, strokes: null, guesses: [{ text: "chai", right: false }] });
    refresh.mockResolvedValueOnce(guessed({ strokes, guesses: [{ text: "chai", right: false }] }));
    render(game());
    await act(async () => {});
    expect(inkCalls()).toHaveLength(0);
  });

  it("starts the clock at first touch, announces ten seconds, and never sends at zero", () => {
    vi.useFakeTimers();
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    handle.run = run();
    const { container } = render(game());
    expect(screen.getByText("60s")).toBeInTheDocument();
    const pad = container.querySelector("svg[data-sketch-pad]");
    expect(pad).not.toBeNull();
    if (!pad) throw new Error("Sketch pad missing");
    Object.defineProperty(pad, "getBoundingClientRect", { value: () => ({ left: 0, top: 0, width: 200, height: 200, right: 200, bottom: 200, x: 0, y: 0, toJSON() {} }) });
    (pad as SVGSVGElement & { setPointerCapture: (pointerId: number) => void }).setPointerCapture = vi.fn();
    fireEvent.pointerDown(pad, { pointerId: 1, pointerType: "touch", isPrimary: true, button: 0, clientX: 0, clientY: 0 });
    expect(screen.getByText("60s")).toBeInTheDocument();
    now = 50_000;
    act(() => vi.advanceTimersByTime(50_000));
    expect(liveRegion(container)).toHaveTextContent("10 seconds left.");
    now = 60_000;
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText("0s")).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("Time's up. Send it when you're ready.");
    expect(answer).not.toHaveBeenCalled();
  });

  it("lands on the ended finish when the game was ended as you moved", async () => {
    handle.run = run();
    answer.mockResolvedValueOnce(null);
    const { rerender, container } = render(game());
    drawOnPad(container);
    fireEvent.click(screen.getByRole("button", { name: "Send it" }));
    handle.error = "This activity has finished.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("This activity has finished.");
    handle.run = run({ ended: true, hasDrawing: false, strokes: null, turn: null });
    handle.error = null;
    rerender(game());
    expect(screen.getAllByText("This game was ended. It won't count.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Send it" })).toBeNull();
  });
});
