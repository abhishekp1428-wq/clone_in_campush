import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, SpsRound, StonePaperScissorsRun } from "@/types";
import { StonePaperScissors } from "./StonePaperScissors";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: { run: StonePaperScissorsRun | undefined; error: string | null; limit: null; busy: boolean } = {
  run: undefined,
  error: null,
  limit: null,
  busy: false,
};
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

// Talk about it puts the game's starter in the chat draft.
const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter }) }));

const COMPLETED_AT = Date.parse("2026-11-21T18:00:00Z");

function sps(over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun {
  return {
    id: "run-1",
    kind: "stone_paper_scissors",
    status: "inProgress",
    startedBy: "me",
    startedAt: 1,
    updatedAt: 1,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    rounds: [],
    score: { mine: 0, theirs: 0 },
    sealed: null,
    partnerThrew: false,
    winner: null,
    ...over,
  };
}

/** A finished match, as the server sends it. */
function over(rounds: SpsRound[], score: StonePaperScissorsRun["score"], winner: StonePaperScissorsRun["winner"]) {
  return sps({ status: "completed", completedAt: COMPLETED_AT, updatedAt: COMPLETED_AT, rounds, score, winner });
}

const MINE: SpsRound = { mine: "paper", theirs: "stone", winner: "me" };
const THEIRS: SpsRound = { mine: "stone", theirs: "paper", winner: "them" };
const TIE: SpsRound = { mine: "scissors", theirs: "scissors", winner: null };

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();

function props(live = false): ActivityScreenProps {
  return {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live,
    onClose,
    onTalk,
  };
}

const game = (live = false) => <StonePaperScissors {...props(live)} />;

/** The pens drawn round a throw: its ink strokes that are showing. */
function pens(option: HTMLElement): string[] {
  return [...option.querySelectorAll("path")]
    .filter((path) => path.hasAttribute("stroke-dasharray") && path.getAttribute("visibility") !== "hidden")
    .map((path) => path.getAttribute("stroke") ?? "");
}

/** One side of the tally at the top: "You 2", "Kavya 1". */
function tally(who: string): HTMLElement {
  return screen.getByText(
    (_, el) => el?.tagName === "SPAN" && new RegExp(`^${who} \\d+$`).test(el.textContent ?? ""),
  );
}

const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');
const countdown = () => screen.queryByText("Revealing")?.closest('[role="status"]') ?? null;

/** Locked in on round 1, then their throw arrives while you watch. */
function revealLive(next: StonePaperScissorsRun, before: Partial<StonePaperScissorsRun> = {}) {
  handle.run = sps({ sealed: next.rounds.at(-1)?.mine ?? "paper", ...before });
  const view = render(game());
  handle.run = next;
  view.rerender(game());
  return view;
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  answer.mockResolvedValue({});
  end.mockResolvedValue({});
  handle.run = undefined;
  handle.error = null;
  handle.busy = false;
});

describe("choosing a throw", () => {
  it("keeps Lock in off until you pick, then throws for the round in play", () => {
    handle.run = sps();
    render(game());
    expect(screen.getByRole("heading", { name: "Throw." })).toBeInTheDocument();
    expect(screen.getByText("Round 1")).toBeInTheDocument();
    const lock = screen.getByRole("button", { name: "Lock in" });
    expect(lock).toBeDisabled();

    const paper = screen.getByRole("radio", { name: "Paper" });
    fireEvent.click(paper);
    expect(paper).toHaveAttribute("aria-checked", "true");
    expect(pens(paper)).toEqual(["hsl(var(--primary))"]);
    expect(pens(screen.getByRole("radio", { name: "Stone" }))).toEqual([]);
    expect(lock).toBeEnabled();
    fireEvent.click(lock);
    expect(answer).toHaveBeenCalledWith("r1", { type: "throw", throw: "paper" });
  });

  it("throws for the round after the revealed ones, ties included", () => {
    handle.run = sps({ rounds: [MINE, TIE], score: { mine: 1, theirs: 0 } });
    render(game());
    fireEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(screen.getByText("Round 3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Scissors" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    expect(answer).toHaveBeenCalledWith("r3", { type: "throw", throw: "scissors" });
  });

  it("sends one throw for a double tap on Lock in", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = sps();
    render(game());
    fireEvent.click(screen.getByRole("radio", { name: "Stone" }));
    const lock = screen.getByRole("button", { name: "Lock in" });
    // Both taps land before the screen redraws.
    act(() => {
      lock.click();
      lock.click();
    });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", { type: "throw", throw: "stone" });
  });

  it("moves the pick with the arrow keys and keeps one tab stop", () => {
    handle.run = sps();
    render(game());
    const [stone, paper, scissors] = ["Stone", "Paper", "Scissors"].map((name) => screen.getByRole("radio", { name }));
    expect(stone).toHaveAttribute("tabindex", "0");
    expect(paper).toHaveAttribute("tabindex", "-1");
    const group = screen.getByRole("radiogroup", { name: "Your throw" });
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(stone).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(paper).toHaveAttribute("aria-checked", "true");
    expect(paper).toHaveAttribute("tabindex", "0");
    expect(stone).toHaveAttribute("tabindex", "-1");
    expect(paper).toHaveFocus();
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(scissors).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowRight" });
    expect(stone).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    expect(scissors).toHaveAttribute("aria-checked", "true");
    expect(scissors).toHaveFocus();
  });

  it("puts yours first in the tally, in your pen", () => {
    handle.run = sps({ rounds: [MINE, THEIRS, MINE], score: { mine: 2, theirs: 1 } });
    render(game());
    expect(tally("You")).toHaveClass("text-primary-ink");
    expect(tally("You")).toHaveTextContent("You 2");
    expect(tally("Kavya")).toHaveTextContent("Kavya 1");
    expect(tally("Kavya")).not.toHaveClass("text-primary-ink");
  });

  it("goes back to choosing, and says why, when a throw fails", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't send your throw.";
      return null;
    });
    handle.run = sps();
    render(game());
    fireEvent.click(screen.getByRole("radio", { name: "Stone" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't send your throw.");
    expect(screen.getByRole("heading", { name: "Throw." })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Stone" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Lock in" })).toBeEnabled();
  });
});

describe("what the line under Throw. says", () => {
  it("says Kavya is choosing too while she's here and hasn't thrown", () => {
    handle.run = sps();
    render(game(true));
    expect(screen.getByText("Kavya is choosing too.")).toBeInTheDocument();
  });

  it("doesn't claim she's choosing when she's away", () => {
    handle.run = sps();
    render(game(false));
    expect(screen.getByText("Kavya hasn't thrown yet.")).toBeInTheDocument();
    expect(screen.queryByText("Kavya is choosing too.")).not.toBeInTheDocument();
  });

  it("says she has thrown once she has", () => {
    handle.run = sps({ partnerThrew: true });
    render(game(true));
    expect(screen.getByText("Kavya has thrown.")).toBeInTheDocument();
  });

  it("waits for her throw once you've locked in", async () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = sps();
    render(game(true));
    fireEvent.click(screen.getByRole("radio", { name: "Scissors" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    expect(await screen.findByText("Waiting for Kavya to throw.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Locked in." })).toBeInTheDocument();
  });
});

describe("coming back to a throw that's waiting", () => {
  it("lands locked in, your throw circled and checked", () => {
    handle.run = sps({ sealed: "scissors" });
    render(game(true));
    const scissors = screen.getByRole("radio", { name: "Scissors" });
    expect(scissors).toHaveAttribute("aria-checked", "true");
    expect(scissors).toBeDisabled();
    expect(pens(scissors)).toEqual(["hsl(var(--primary))"]);
    expect(screen.getByRole("radio", { name: "Stone" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("heading", { name: "Locked in." })).toBeInTheDocument();
    expect(screen.getByText("Waiting for Kavya to throw.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });
});

describe("the reveal", () => {
  it("keeps their throw hidden through the countdown, then shows both throws", async () => {
    const { container } = revealLive(sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } }));

    // Counting: your throw still circled, theirs nowhere, the score not yet moved.
    expect(countdown()).toBeInTheDocument();
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Stone" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Round to/)).not.toBeInTheDocument();
    expect(tally("You")).toHaveTextContent("You 0");
    expect(screen.getByText("Kavya has thrown.")).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("");

    await screen.findByRole("button", { name: "Next round" });
    // The throws are gone from the page, not hidden.
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(countdown()).not.toBeInTheDocument();
    const theirs = screen.getByRole("figure", { name: "Kavya" });
    const mine = screen.getByRole("figure", { name: "You" });
    expect(within(theirs).getByRole("img", { name: "Stone" })).toBeInTheDocument();
    expect(within(mine).getByRole("img", { name: "Paper" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Yours." })).toBeInTheDocument();
    expect(screen.getAllByText("Paper covers stone. Round to you.").length).toBeGreaterThan(0);
    expect(tally("You")).toHaveTextContent("You 1");
    expect(screen.getByText("Round 1")).toBeInTheDocument();
  });

  it("counts down in marigold, in a clipped band below the throws, never over them", () => {
    motion.reduce = false;
    revealLive(sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } }));
    const status = countdown();
    const group = screen.getByRole("radiogroup");
    expect(status).not.toBeNull();
    expect(within(status as HTMLElement).getByText("3")).toHaveClass("text-marigold");
    expect(group.contains(status)).toBe(false);
    expect(group.compareDocumentPosition(status as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The stamp arrives at 2.2x: its band clips it, so it can't paint over the names above.
    expect(status?.parentElement).toHaveClass("overflow-hidden");
  });

  it("skips the stamps under reduced motion: a pause, then the reveal", async () => {
    revealLive(sps({ rounds: [THEIRS], score: { mine: 0, theirs: 1 } }));
    expect(within(countdown() as HTMLElement).queryByText(/\d/)).not.toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Kavya's." })).toBeInTheDocument();
    expect(screen.getAllByText("Paper covers stone. Round to Kavya.").length).toBeGreaterThan(0);
  });

  it("calls a tie again", async () => {
    revealLive(sps({ rounds: [TIE] }));
    expect(await screen.findByRole("heading", { name: "Again." })).toBeInTheDocument();
    expect(screen.getAllByText("Same throw. This round doesn't count.").length).toBeGreaterThan(0);
  });

  it("counts down when their throw was already in as you lock in", async () => {
    answer.mockImplementation(async () => {
      handle.run = sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } });
      return handle.run;
    });
    handle.run = sps({ partnerThrew: true });
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    await waitFor(() => expect(answer).toHaveBeenCalled());
    rerender(game());
    expect(countdown()).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Yours." })).toBeInTheDocument();
  });

  it("shows a round revealed behind a lost answer, without a countdown, and forgets the pick", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't send your throw.";
      return null;
    });
    handle.run = sps({ partnerThrew: true });
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("radio", { name: "Paper" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    await screen.findByRole("alert");
    // The server took it after all: the next copy of the run has the round revealed.
    handle.error = null;
    handle.run = sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } });
    rerender(game());
    expect(countdown()).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Yours." })).toBeInTheDocument();
    expect(screen.getByText("Round 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("shows a round thrown from your other device without a countdown, and forgets this one's pick", () => {
    handle.run = sps();
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("radio", { name: "Scissors" }));
    handle.run = sps({ rounds: [THEIRS], score: { mine: 0, theirs: 1 } });
    rerender(game());
    expect(countdown()).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kavya's." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Lock in" })).toBeDisabled();
  });

  it("shows a round already revealed without a countdown when you open it", () => {
    handle.run = sps({ rounds: [THEIRS], score: { mine: 0, theirs: 1 } });
    render(game());
    expect(countdown()).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kavya's." })).toBeInTheDocument();
    expect(screen.getAllByText("Paper covers stone. Round to Kavya.").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(screen.getByRole("heading", { name: "Throw." })).toBeInTheDocument();
    expect(screen.getByText("Round 2")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveAttribute("aria-checked", "false");
  });

  it("announces each verdict in a live region that was already there", async () => {
    const { container, rerender } = revealLive(sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } }));
    const region = liveRegion(container);
    expect(region).not.toBeNull();
    await screen.findByRole("button", { name: "Next round" });
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("Paper covers stone. Round to you.");

    fireEvent.click(screen.getByRole("button", { name: "Next round" }));
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("");
    handle.run = sps({ rounds: [MINE], score: { mine: 1, theirs: 0 }, sealed: "stone" });
    rerender(game());
    handle.run = sps({ rounds: [MINE, THEIRS], score: { mine: 1, theirs: 1 } });
    rerender(game());
    await screen.findByRole("heading", { name: "Kavya's." });
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("Paper covers stone. Round to Kavya.");
  });
});

describe("motion only for what you saw land", () => {
  /** How a thrown card starts: framer writes its first frame into the style. */
  const firstFrame = (who: string) => (screen.getByRole("figure", { name: who }) as HTMLElement).style;

  it("shows a round revealed while you were away as it stands: no throw-in, no fade", () => {
    motion.reduce = false;
    handle.run = sps({ rounds: [THEIRS], score: { mine: 0, theirs: 1 } });
    render(game());
    expect(firstFrame("Kavya").opacity).not.toBe("0");
    expect(firstFrame("You").transform).not.toContain("translateY");
    const verdict = screen.getAllByText("Paper covers stone. Round to Kavya.").find((el) => el.tagName === "P" && !el.classList.contains("sr-only"));
    expect((verdict as HTMLElement).style.opacity).not.toBe("0");
  });

  it("shows a finish opened later as it stands", () => {
    motion.reduce = false;
    handle.run = over([MINE, MINE, MINE], { mine: 3, theirs: 0 }, "me");
    render(game());
    expect(firstFrame("Kavya").opacity).not.toBe("0");
  });

  it("throws the pair in when its countdown played here", async () => {
    motion.reduce = false;
    revealLive(sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } }));
    await screen.findByRole("figure", { name: "Kavya" }, { timeout: 3000 });
    // Still fading in when it appears (a pair shown as it stands starts at full opacity).
    expect(Number(firstFrame("Kavya").opacity)).toBeLessThan(1);
  });
});

describe("the finish", () => {
  it("is yours: You take it., the last pair, a gold stub, and no End game", async () => {
    const { container } = revealLive(over([MINE, THEIRS, MINE, MINE], { mine: 3, theirs: 1 }, "me"), {
      rounds: [MINE, THEIRS, MINE],
      score: { mine: 2, theirs: 1 },
    });
    expect(tally("You")).toHaveTextContent("You 2");
    expect(await screen.findByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(within(screen.getByRole("figure", { name: "You" })).getByRole("img", { name: "Paper" })).toBeInTheDocument();
    expect(within(screen.getByRole("figure", { name: "Kavya" })).getByRole("img", { name: "Stone" })).toBeInTheDocument();
    expect(screen.getAllByText("Paper covers stone. Round to you.").length).toBeGreaterThan(0);
    // The stub comes a render after the heading.
    expect(await screen.findByText("You won")).toBeInTheDocument();
    expect(screen.getByText("Kept in your Duo.")).toBeInTheDocument();
    const line = screen.getByText(/^Stone Paper Scissors · 3\u20131\s· /);
    expect(line.closest(".bg-marigold")).not.toBeNull();
    expect(tally("You")).toHaveTextContent("You 3");
    expect(liveRegion(container)).toHaveTextContent("Paper covers stone. Round to you. You take it.");
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Round \d/)).not.toBeInTheDocument();

    // Ruling 34: Rematch, Talk about it, Back to games.
    const actions = screen.getAllByRole("button").map((button) => button.textContent);
    expect(actions.slice(-3)).toEqual(["Rematch", "Talk about it", "Back to games"]);
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    // Stone Paper Scissors has no starter: Talk about it just opens the chat.
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).not.toHaveBeenCalled();
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is Kavya's when she took it, her number first", () => {
    handle.run = over([THEIRS, MINE, THEIRS, TIE, THEIRS], { mine: 1, theirs: 3 }, "them");
    render(game());
    expect(countdown()).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Kavya takes it." })).toBeInTheDocument();
    expect(screen.getByText("Kavya won")).toBeInTheDocument();
    expect(screen.getByText(/^Stone Paper Scissors · 3\u20131\s· /)).toBeInTheDocument();
    expect(screen.getAllByText("Paper covers stone. Round to Kavya.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
  });

  it("is nobody's on a draw", () => {
    handle.run = over([MINE, THEIRS, TIE, MINE, THEIRS, TIE, TIE, TIE, TIE], { mine: 2, theirs: 2 }, "draw");
    render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.getByText("A draw")).toBeInTheDocument();
    expect(screen.getByText(/^Stone Paper Scissors · 2\u20132\s· /)).toBeInTheDocument();
    expect(screen.getAllByText("Same throw. This round doesn't count.").length).toBeGreaterThan(0);
  });

  it("says a game that was ended won't count, and offers no End game", () => {
    handle.run = sps({
      status: "completed",
      ended: true,
      completedAt: COMPLETED_AT,
      rounds: [MINE],
      score: { mine: 1, theirs: 0 },
    });
    render(game());
    expect(screen.getAllByText("This game was ended. It won't count.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: /takes it/ })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
    // No stub, so nothing was kept.
    expect(screen.queryByText("Kept in your Duo.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
  });
});

describe("ended or finished: the server's word", () => {
  it("is ended when the server says so, whatever else the run carries", () => {
    handle.run = { ...over([MINE, MINE, MINE], { mine: 3, theirs: 0 }, "me"), ended: true };
    const { container } = render(game());
    expect(liveRegion(container)).toHaveTextContent("This game was ended. It won't count.");
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
  });

  it("is a finish, not an ended game, on a draw", () => {
    handle.run = over([MINE, THEIRS, TIE], { mine: 1, theirs: 1 }, "draw");
    render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.queryByText("This game was ended. It won't count.")).not.toBeInTheDocument();
  });
});

describe("ending the game", () => {
  async function endFromMenu() {
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await waitFor(() => expect(end).toHaveBeenCalledOnce());
  }

  it("ends the game from the menu and leaves", async () => {
    handle.run = sps();
    render(game());
    await endFromMenu();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("stays, and says why, when ending fails", async () => {
    end.mockResolvedValue(null);
    handle.run = sps({ sealed: "stone" });
    const { rerender } = render(game());
    await endFromMenu();
    // The hook keeps the failure; the screen shows it where you are.
    handle.error = "Couldn't end the game.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
    expect(screen.getByRole("heading", { name: "Locked in." })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ["choosing", sps()],
    ["locked in", sps({ sealed: "paper" })],
    ["looking at a reveal", sps({ rounds: [MINE], score: { mine: 1, theirs: 0 } })],
    ["at the finish", over([MINE, MINE, MINE], { mine: 3, theirs: 0 }, "me")],
    ["on an ended game", sps({ status: "completed", ended: true, rounds: [] })],
  ])("shows a failed call as plain text while %s", (_, run) => {
    handle.run = run;
    handle.error = "Something went wrong.";
    render(game());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong.");
    expect(alert.tagName).toBe("P");
  });

  it("opens on the error, with Try again, when the game couldn't start", () => {
    handle.error = "Couldn't open the game.";
    render(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't open the game.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(restart).toHaveBeenCalledOnce();
  });
});
