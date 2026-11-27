import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { formatShortDate } from "@/lib/date";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { newDuo } from "@/state/duo/model";
import type { Duo, PetalsGuess, PetalsRun, ProfileId } from "@/types";
import { Petals } from "./Petals";
import type { ActivityScreenProps } from "./types";

// SC15 is N/A for Petals: a letter sends on the first tap.
const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: {
  run: PetalsRun | undefined;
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

function guess(letter: string, hit: boolean): PetalsGuess {
  return { letter, hit };
}

function run(over: Partial<PetalsRun> = {}): PetalsRun {
  return {
    id: "petals-1",
    kind: "petals",
    status: "inProgress",
    startedBy: "me",
    startedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    setter: "me",
    offers: [
      { word: "PROXY", hint: "campus slang" },
      { word: "CHAI", hint: "canteen order" },
      { word: "SCOOT", hint: "getting around" },
    ],
    word: null,
    hint: null,
    pattern: null,
    guesses: [],
    wrong: 0,
    turn: "me",
    winner: null,
    ...over,
  };
}

function picked(over: Partial<PetalsRun> = {}): PetalsRun {
  return run({
    offers: null,
    word: "PROXY",
    hint: "campus slang",
    pattern: ["P", null, null, "X", null],
    turn: "them",
    ...over,
  });
}

function guessing(over: Partial<PetalsRun> = {}): PetalsRun {
  return run({
    setter: "them",
    offers: null,
    word: null,
    hint: "campus slang",
    pattern: ["P", null, null, "X", null],
    turn: "me",
    ...over,
  });
}

function completed(over: Partial<PetalsRun> = {}): PetalsRun {
  return run({
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    offers: null,
    word: "PROXY",
    hint: "campus slang",
    pattern: ["P", "R", "O", "X", "Y"],
    guesses: [guess("P", true), guess("R", true), guess("O", true), guess("X", true), guess("Y", true)],
    turn: null,
    winner: "them",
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

const game = (over: Partial<ActivityScreenProps> = {}) => <Petals {...props(over)} />;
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

function endFromMenu() {
  fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
  fireEvent.click(screen.getByRole("button", { name: "End game" }));
  fireEvent.click(screen.getByRole("button", { name: "End game" }));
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

describe("Petals screen", () => {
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
    fireEvent.click(screen.getByRole("radio", { name: /PROXY/ }));
    fireEvent.click(screen.getByRole("button", { name: "Give Kavya this word" }));
    await settle();
    rerender(game());
    const pickingError = screen.getByRole("alert");
    expect(pickingError).toHaveTextContent("Couldn't connect.");
    expect(pickingError.tagName).toBe("P");
    expect(pickingError.className).toContain("text-center");
    expect(pickingError.closest('[class*="ring-"]')).toBeNull();
    expect(pickingError.closest('[class*="border"]')).toBeNull();

    handle.run = guessing();
    handle.error = null;
    rerender(game());
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't connect.");
    expect(screen.getByRole("alert").className).toContain("text-center");
  });

  it("shows a failed End game in every phase that offers it", async () => {
    handle.run = run();
    end.mockImplementation(async () => {
      handle.error = "Couldn't connect.";
      return null;
    });
    const { rerender } = render(game());
    endFromMenu();
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't connect.");
    expect(screen.getByText("Pick a word for Kavya.")).toBeInTheDocument();

    handle.run = guessing();
    handle.error = null;
    rerender(game());
    endFromMenu();
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't connect.");

    // Waiting for their word, and watching them guess yours.
    for (const phase of [guessing({ pattern: null, hint: null, turn: "them" }), picked()]) {
      handle.run = phase;
      handle.error = null;
      rerender(game());
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      endFromMenu();
      await settle();
      rerender(game());
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't connect.");
    }

    end.mockResolvedValue(picked({ status: "completed", ended: true, completedAt: COMPLETED_AT, turn: null }));
    endFromMenu();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("asks for a word for their first name, in a heading capped like the others", () => {
    handle.run = run();
    render(game({ partner: { role: "them", name: "Bob Kapoorswaminathan", photo: undefined } }));
    const heading = screen.getByRole("heading", { name: "Pick a word for Bob." });
    expect(heading.className).toContain("text-[clamp(28px,10vw,2.3rem)]");
    expect(heading.className).toContain("[overflow-wrap:break-word]");
    expect(screen.getByRole("button", { name: "Give Bob Kapoorswaminathan this word" })).toBeInTheDocument();
  });

  it("keeps the keys steady while a guess sends: no flicker to disabled", () => {
    handle.run = guessing();
    handle.busy = true;
    render(game());
    expect(screen.getByRole("button", { name: "A" })).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    expect(answer).not.toHaveBeenCalled();
  });

  it("offers no End game on a finished run, and opens on the finish", () => {
    handle.run = completed();
    render(game());
    expect(screen.getByRole("heading", { name: "Kavya found it." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
  });

  it("restores itself on reload: own state checked, nothing animated", () => {
    motion.reduce = false;
    watchInk();
    handle.run = picked({ guesses: [guess("P", true), guess("E", false)], wrong: 1 });
    const { container, unmount } = render(game());
    expect(screen.getByRole("img", { name: "P R O X Y" })).toBeInTheDocument();
    const setterLetters = screen.getByRole("img", { name: "P R O X Y" }).querySelectorAll("span");
    expect(setterLetters[0]).toHaveClass("border-foreground", "text-foreground");
    expect(setterLetters[1]).toHaveClass("border-dashed", "border-muted-foreground", "text-muted-foreground");
    expect(setterLetters[3]).toHaveClass("border-foreground", "text-foreground");
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(26);
    expect(screen.getByRole("img", { name: "A daisy with six petals left and one on the ground" })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-on-flower]")).toHaveLength(6);
    expect(container.querySelectorAll("[data-fallen]")).toHaveLength(1);
    expect(container.querySelector('[role="list"][aria-label="Kavya\'s letters"]')?.querySelectorAll("path")).toHaveLength(52);
    expect(container.querySelector("[data-falling]")).toBeNull();
    expect(inkCalls()).toHaveLength(0);

    unmount();
    handle.run = guessing({ guesses: [guess("A", true)], pattern: ["P", null, null, "X", null] });
    const next = render(game());
    expect(screen.getByRole("button", { name: "A, in the word" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "E" })).toHaveAttribute("aria-disabled", "false");
    expect(next.container.querySelector('[role="group"][aria-label="Letters"]')?.querySelectorAll("button[aria-label]")).toHaveLength(26);
    expect(next.container.querySelector('[role="group"][aria-label="Letters"]')?.querySelectorAll("path")).toHaveLength(52);
  });

  it("animates only what arrives while you watch", () => {
    motion.reduce = false;
    watchInk();
    handle.run = picked();
    const { container, rerender } = render(game());
    animateFrames = [];
    handle.run = picked({ guesses: [guess("E", false)], wrong: 1 });
    rerender(game());
    expect(inkCalls()).toHaveLength(1);
    expect(container.querySelectorAll("[data-falling]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-fallen]")).toHaveLength(1);
  });

  it("sends one command for a double tap", async () => {
    handle.run = guessing();
    let finish: ((value: PetalsRun | null) => void) | undefined;
    answer.mockImplementation(() => new Promise<PetalsRun | null>((resolve) => (finish = resolve)));
    render(game());
    const a = screen.getByRole("button", { name: "A" });
    fireEvent.click(a);
    fireEvent.click(a);
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("g1", { type: "letter", letter: "A" });
    await act(async () => finish?.(null));

    cleanupRendered();
    answer.mockClear();
    handle.run = run();
    finish = undefined;
    answer.mockImplementation(() => new Promise<PetalsRun | null>((resolve) => (finish = resolve)));
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("radio", { name: /PROXY/ }));
    const give = screen.getByRole("button", { name: "Give Kavya this word" });
    fireEvent.click(give);
    fireEvent.click(give);
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("word", { type: "word_pick", choice: 0 });
    await act(async () => finish?.(null));
    rerender(game());
  });

  it("drops a stale pick when its turn has passed", () => {
    handle.run = run();
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("radio", { name: /PROXY/ }));
    expect(screen.getByRole("radio", { name: /PROXY/ })).toHaveAttribute("aria-checked", "true");
    handle.run = picked();
    rerender(game());
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Give Kavya this word" })).not.toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("announces each move and the finish in a live region there from the start", async () => {
    handle.run = run({ setter: "them", pattern: null, offers: null });
    const { container, rerender } = render(game());
    expect(liveRegion(container)).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("");
    expect(screen.queryByText("PROXY")).not.toBeInTheDocument();
    handle.run = guessing();
    rerender(game());
    await waitFor(() => expect(liveRegion(container)).toHaveTextContent("Kavya picked your word."));
    handle.run = guessing({ guesses: [guess("E", false)], wrong: 1 });
    rerender(game());
    await waitFor(() => expect(liveRegion(container)).toHaveTextContent("No E. Six petals left."));
    handle.run = completed({
      setter: "them",
      winner: "me",
      guesses: [guess("E", false), guess("P", true), guess("R", true), guess("O", true), guess("X", true), guess("Y", true)],
      pattern: ["P", "R", "O", "X", "Y"],
    });
    rerender(game());
    await waitFor(() => expect(liveRegion(container)).toHaveTextContent("You found it."));
  });

  it("moves with the arrow keys, acts with Enter or Space, one tab stop", () => {
    handle.run = run();
    const { rerender } = render(game());
    const radios = screen.getAllByRole("radio");
    expect(radios.filter((radio) => radio.getAttribute("tabindex") === "0")).toHaveLength(1);
    fireEvent.click(radios[0]!);
    fireEvent.keyDown(radios[0]!, { key: "ArrowDown" });
    expect(radios[1]).toHaveFocus();
    expect(radios[1]).toHaveAttribute("aria-checked", "true");

    handle.run = guessing();
    rerender(game());
    const keys = screen.getAllByRole("button", { name: /^[A-Z]$/ });
    expect(keys.filter((key) => key.getAttribute("tabindex") === "0")).toHaveLength(1);
    fireEvent.keyDown(keys[0]!, { key: "ArrowRight" });
    expect(keys[1]).toHaveFocus();
    fireEvent.keyDown(keys[1]!, { key: "E" });
    expect(keys[4]).toHaveFocus();
    expect(answer).not.toHaveBeenCalled();
    fireEvent.keyDown(keys[4]!, { key: "Enter" });
    fireEvent.click(keys[4]!);
    expect(answer).toHaveBeenCalledWith("g1", { type: "letter", letter: "E" });
  });

  it("words the wait truthfully, with her real name", () => {
    handle.run = picked({ setter: "me", turn: "them" });
    const { unmount } = render(game({ live: true }));
    expect(screen.getByText("Kavya is guessing…")).toBeInTheDocument();
    unmount();
    const away = render(game({ live: false }));
    expect(screen.getByText("Kavya hasn't guessed yet.")).toBeInTheDocument();
    expect(screen.getByText("They play whenever they're next here.")).toBeInTheDocument();
    away.unmount();
    handle.run = picked({ setter: "me", turn: "them", guesses: [guess("A", true)] });
    render(game({ live: false }));
    expect(screen.getByText("Kavya guesses whenever they're next here.")).toBeInTheDocument();

    cleanupRendered();
    handle.run = run({ setter: "them", pattern: null });
    const waiting = render(game({ live: true }));
    expect(screen.getByText("Kavya is picking your word…")).toBeInTheDocument();
    waiting.unmount();
    const notHere = render(game({ live: false }));
    expect(screen.getByText("Kavya hasn't picked your word yet.")).toBeInTheDocument();
    notHere.rerender(game({ live: true }));
    notHere.rerender(game({ live: false }));
    expect(screen.getByText("Kavya stepped away.")).toBeInTheDocument();
    expect(screen.getByText("The game is saved.")).toBeInTheDocument();
  });

  it("shows the server's result, never its own", () => {
    handle.run = completed({
      setter: "me",
      wrong: 7,
      winner: "me",
      pattern: ["P", "R", "O", "X", "Y"],
      guesses: [guess("P", true), guess("R", true), guess("O", true), guess("X", true), guess("Y", true), guess("E", false)],
    });
    render(game());
    expect(screen.getByRole("heading", { name: "Your word held." })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "You found it." })).not.toBeInTheDocument();
  });

  it("finishes on GameFinish", async () => {
    handle.run = completed({ setter: "them", winner: "me", wrong: 4 });
    const first = render(game());
    const day = formatShortDate(COMPLETED_AT).replace(/ /g, "\u00a0");
    const title = await screen.findByText("You won");
    await waitFor(() => expect(title.closest(".stub")?.querySelector(":scope > span:last-child")?.textContent).toBe(`Petals · 3\u00a0left\u00a0· ${day}`));
    expect(screen.getByText("Kept in your Duo.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();

    first.unmount();
    handle.run = completed({ ended: true, winner: null });
    render(game());
    expect(screen.getAllByText("This game was ended. It won't count.")).toHaveLength(2);
    expect(screen.queryByText("Kept in your Duo.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^[A-Z]$/ })).not.toBeInTheDocument();
  });

  it("lands on the ended finish when the game was ended as you moved", async () => {
    handle.run = guessing();
    answer.mockImplementation(async () => {
      handle.error = "This activity has finished.";
      return null;
    });
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("button", { name: "A" }));
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("This activity has finished.");
    handle.run = completed({ ended: true, winner: null, status: "completed", turn: null });
    rerender(game());
    expect(screen.getByText("This activity has finished.")).toBeInTheDocument();
    expect(screen.getAllByText("This game was ended. It won't count.")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /^[A-Z]$/ })).not.toBeInTheDocument();
  });

  it("holds the last petal before the finish", async () => {
    vi.useFakeTimers();
    motion.reduce = false;
    handle.run = guessing({ guesses: Array.from({ length: 6 }, (_, index) => guess(String.fromCharCode(65 + index), false)), wrong: 6 });
    const { container, rerender } = render(game());
    handle.run = completed({
      setter: "them",
      wrong: 7,
      winner: "them",
      guesses: [...handle.run!.guesses, guess("G", false)],
      pattern: ["P", null, null, "X", null],
    });
    rerender(game());
    expect(screen.queryByRole("heading", { name: "The petals ran out." })).not.toBeInTheDocument();
    await act(async () => Promise.resolve());
    expect(container.querySelectorAll("[data-falling]")).toHaveLength(1);
    await act(async () => vi.advanceTimersByTime(FINISH_HOLD_MS));
    expect(screen.getByRole("heading", { name: "The petals ran out." })).toBeInTheDocument();

    motion.reduce = true;
    cleanupRendered();
    handle.run = completed({ setter: "them", wrong: 7, winner: "them" });
    render(game());
    expect(screen.getByRole("heading", { name: "The petals ran out." })).toBeInTheDocument();
  });

  it("never stretches a pen", () => {
    handle.run = guessing();
    const { container } = render(game());
    expect(container.querySelector('[preserveAspectRatio="none"]')).toBeNull();
  });
});

function cleanupRendered() {
  cleanup();
}
