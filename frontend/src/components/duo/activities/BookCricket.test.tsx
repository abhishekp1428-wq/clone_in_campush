import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import { afterLayout, layOut } from "@/test/layout";
import type { BookCricketRun, CricketBall, CricketInnings, Duo, Participant, ProfileId } from "@/types";
import { BookCricket } from "./BookCricket";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

/**
 * The page turn, as PageFlip promises it (its own tests hold it to that): the
 * first key only opens the book; a new key turns the page once, and a newer
 * one mid-turn starts it again and the old turn never calls back. With reduced
 * motion it says it has turned at once. Here a test ends each turn itself.
 */
interface Turn {
  key: string | number;
  live: boolean;
  finish: () => void;
}
const flips = vi.hoisted(() => ({ turns: [] as Turn[] }));
vi.mock("@/components/motion/PageFlip", async () => {
  const { useLayoutEffect, useRef } = await import("react");
  function PageFlip({
    flipKey,
    onTurned,
    className,
    children,
  }: {
    flipKey: string | number;
    onTurned?: () => void;
    className?: string;
    children: ReactNode;
  }) {
    const last = useRef(flipKey);
    const callback = useRef(onTurned);
    useLayoutEffect(() => {
      callback.current = onTurned;
    });
    useLayoutEffect(() => {
      if (Object.is(last.current, flipKey)) return;
      last.current = flipKey;
      for (const turn of flips.turns) turn.live = false;
      if (motion.reduce) {
        callback.current?.();
        return;
      }
      const turn: Turn = {
        key: flipKey,
        live: true,
        finish: () => {
          if (!turn.live) return;
          turn.live = false;
          callback.current?.();
        },
      };
      flips.turns.push(turn);
    }, [flipKey]);
    return (
      <div data-testid="right-page" className={className}>
        {children}
      </div>
    );
  }
  return { PageFlip };
});

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: { run: BookCricketRun | undefined; error: string | null; limit: null; busy: boolean } = {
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

// Balls as the server sends them: the page it opened, and what it made of it.
const two = (page = 12): CricketBall => ({ page, result: "runs", runs: 2 });
const four = (page = 124): CricketBall => ({ page, result: "runs", runs: 4 });
const six = (page = 146): CricketBall => ({ page, result: "runs", runs: 6 });
const noBall = (page = 58): CricketBall => ({ page, result: "noBall", runs: 1 });
const out = (page = 140): CricketBall => ({ page, result: "out", runs: 0 });

/** An innings as the server counts it: every ball but a no-ball is legal (the out too); an out, or six legal balls, ends it. */
function inn(batter: Participant, balls: CricketBall[], over: Partial<CricketInnings> = {}): CricketInnings {
  const legalBalls = balls.filter((ball) => ball.result !== "noBall").length;
  const isOut = balls.some((ball) => ball.result === "out");
  const total = balls.reduce((sum, ball) => sum + ball.runs, 0);
  return { batter, balls, total, legalBalls, out: isOut, done: isOut || legalBalls >= 6, ...over };
}

function cricket(over: Partial<BookCricketRun> = {}): BookCricketRun {
  return {
    id: "run-1",
    kind: "book_cricket",
    status: "inProgress",
    startedBy: "me",
    startedAt: 1,
    updatedAt: 1,
    completedAt: null,
    version: 1,
    moment: null,
    ended: false,
    batting: "me",
    innings: [inn("me", [])],
    target: null,
    winner: null,
    ...over,
  };
}

/** You bat first, with these balls so far. */
const batting = (balls: CricketBall[]) => cricket({ innings: [inn("me", balls)] });

/** Kavya bats first, with these balls so far. */
const watching = (balls: CricketBall[]) =>
  cricket({ startedBy: "them", batting: "them", innings: [inn("them", balls)] });

/** The first innings is over; the chaser has these balls so far. */
function chasing(first: CricketInnings, balls: CricketBall[]): BookCricketRun {
  const chaser: Participant = first.batter === "me" ? "them" : "me";
  return cricket({
    startedBy: first.batter,
    batting: chaser,
    innings: [first, inn(chaser, balls)],
    target: first.total + 1,
  });
}

/** A finished game, as the server sends it: both innings over (the chase may end on reaching the target). */
function finished(first: CricketInnings, second: CricketInnings, winner: BookCricketRun["winner"]): BookCricketRun {
  return cricket({
    startedBy: first.batter,
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    batting: null,
    innings: [first, { ...second, done: true }],
    target: first.total + 1,
    winner,
  });
}

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();

function props(name = "Kavya"): ActivityScreenProps {
  return {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name, photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live: true,
    onClose,
    onTalk,
  };
}

const game = (name?: string) => <BookCricket {...props(name)} />;

/** Opens the game on `before`, then `after` arrives while you watch. */
function arrive(before: BookCricketRun, after: BookCricketRun) {
  handle.run = before;
  const view = render(game());
  handle.run = after;
  view.rerender(game());
  return view;
}

const openButton = () => screen.getByRole("button", { name: "Open the book" });
const book = () => screen.getByRole("img", { name: /^(Page \d+|The book)/ });
const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');
/** Exactly what the live region says now. */
const said = (container: HTMLElement) => liveRegion(container)?.textContent ?? null;
/** A scorecard label, read as one line ("Kavya · batting"), however its parts are split. */
const label = (text: string) =>
  within(scorecard()).getByText(
    (_, el) => el?.tagName === "SPAN" && el.children.length > 0 && (el.textContent ?? "").replace(/\s+/g, " ") === text,
  );
const scorecard = () => screen.getByRole("group", { name: "Scorecard" });
const innings = (name: string) => screen.getByRole("list", { name });
/** The pen round the left page's last digit, while it shows. */
function ring(): string | null {
  const path = book().querySelector("path[stroke-dasharray]");
  return path && path.getAttribute("visibility") !== "hidden" ? path.getAttribute("stroke") : null;
}
/** The stamp on the book (it's drawn, so screen readers skip it). */
const stamp = (word: string) => within(book()).queryByText(word);
const pendingTurns = () => flips.turns.filter((turn) => turn.live);
function finishTurn() {
  const turn = pendingTurns().at(-1);
  if (!turn) throw new Error("no page is turning");
  act(() => turn.finish());
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  flips.turns = [];
  answer.mockResolvedValue({});
  end.mockResolvedValue({});
  handle.run = undefined;
  handle.error = null;
  handle.busy = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("opening the book", () => {
  it("opens it for your next ball", () => {
    handle.run = batting([two(), six()]);
    render(game());
    expect(openButton()).toBeEnabled();
    fireEvent.click(openButton());
    expect(answer).toHaveBeenCalledWith("b3", { type: "ball" });
  });

  it("starts the book shut, with the whole innings to go", () => {
    handle.run = batting([]);
    render(game());
    expect(screen.getByRole("img", { name: "The book, not opened yet." })).toBeInTheDocument();
    expect(screen.getByText("You're batting first.")).toBeInTheDocument();
    fireEvent.click(openButton());
    expect(answer).toHaveBeenCalledWith("b1", { type: "ball" });
  });

  it("counts only your own balls when you chase", () => {
    handle.run = chasing(inn("them", [six(), four(), out()]), [two(), noBall()]);
    render(game());
    fireEvent.click(openButton());
    expect(answer).toHaveBeenCalledWith("b3", { type: "ball" });
  });

  it("sends one ball for a double tap", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = batting([two()]);
    render(game());
    // Both taps land before the screen redraws.
    act(() => {
      openButton().click();
      openButton().click();
    });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("b2", { type: "ball" });
  });

  it("keeps the book shut while a ball is on its way", () => {
    handle.run = batting([two()]);
    handle.busy = true;
    render(game());
    expect(openButton()).toBeDisabled();
  });

  it("says why a ball failed, and sends the same ball again, never a new one", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't open the book.";
      return null;
    });
    handle.run = batting([two()]);
    const { rerender } = render(game());
    fireEvent.click(openButton());
    await waitFor(() => expect(answer).toHaveBeenCalledOnce());
    // The hook keeps the failure and redraws the screen with it.
    await act(async () => {});
    rerender(game());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't open the book.");
    expect(alert.tagName).toBe("P");
    expect(openButton()).toBeEnabled();
    fireEvent.click(openButton());
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
    expect(answer.mock.calls).toEqual([
      ["b2", { type: "ball" }],
      ["b2", { type: "ball" }],
    ]);
  });
});

describe("out of turn", () => {
  it("keeps the book shut while Kavya bats first, and says so", () => {
    handle.run = watching([four()]);
    render(game());
    expect(openButton()).toBeDisabled();
    expect(screen.getByText("Kavya is batting.")).toBeInTheDocument();
    fireEvent.click(openButton());
    expect(answer).not.toHaveBeenCalled();
  });

  it("keeps it shut while Kavya chases, and says what she needs", () => {
    handle.run = chasing(inn("me", [six(), four(), two(), out()]), [four()]);
    render(game());
    expect(openButton()).toBeDisabled();
    expect(screen.getByText("Kavya needs 9 to win.")).toBeInTheDocument();
  });
});

describe("the scorecard and the line", () => {
  it("puts you first, batting, in your pen, and Kavya next", () => {
    handle.run = batting([six(), noBall(), two()]);
    render(game());
    const card = scorecard();
    expect(card).toHaveClass("bg-paper");
    expect(label("You · batting")).toBeInTheDocument();
    expect(within(card).getByText("9")).toHaveClass("text-primary-ink");
    expect(within(card).getByText("2 balls")).toBeInTheDocument();
    expect(within(card).getByText("Kavya")).toBeInTheDocument();
    expect(within(card).getByText("bats next")).toBeInTheDocument();
    expect(within(card).queryByText("Target")).not.toBeInTheDocument();
  });

  it("gives the target in a chase, and the line says what you need", () => {
    handle.run = chasing(inn("them", [six(), four(), four(), out()]), [six()]);
    render(game());
    const card = scorecard();
    expect(within(card).getByText("Target")).toBeInTheDocument();
    expect(within(card).getByText("15")).toBeInTheDocument();
    expect(label("You · batting")).toBeInTheDocument();
    expect(within(card).getByText("14")).not.toHaveClass("text-primary-ink");
    expect(screen.getByText("You need 9 to win.")).toBeInTheDocument();
    expect(openButton()).toBeEnabled();
  });

  it("keeps \"· batting\" in view beside a long name: the name gives way, never the word", () => {
    const long = "Aishwaryalakshmi Raghunathan-Subramanian";
    handle.run = watching([four()]);
    render(game(long));
    const whole = label(long + " · batting");
    const [name, batting] = [...whole.children];
    expect(whole).toHaveClass("flex", "min-w-0");
    expect(name).toHaveTextContent(long);
    expect(name).toHaveClass("min-w-0", "truncate");
    expect(batting).toHaveTextContent("· batting");
    expect(batting).toHaveClass("shrink-0");
    expect(batting).not.toHaveClass("truncate");
  });

  it("says what Kavya needs once your innings is over, before her first ball", () => {
    handle.run = chasing(inn("me", [six(), six(), four(), two(), two(), two()]), []);
    render(game());
    expect(screen.getByText("Kavya needs 23 to win.")).toBeInTheDocument();
    expect(label("Kavya · batting")).toBeInTheDocument();
    expect(within(scorecard()).getByText("0 balls")).toBeInTheDocument();
  });
});

describe("at large text", () => {
  it("keeps \"n balls\" whole, and stacks the scorecard when it's too narrow for three columns", async () => {
    // A 411px phone at Android's 200% text: 379px of card, text drawn at 32px a rem.
    layOut(379, 32);
    handle.run = chasing(inn("them", [six(), four(), four(), out()]), [six()]);
    render(game());
    await afterLayout();
    const card = scorecard();
    expect(within(card).getByText("1 ball")).toHaveClass("whitespace-nowrap");
    // The card's own width decides, against its text as drawn.
    expect(card.parentElement).toHaveAttribute("data-narrow");
    expect(card.className).toContain("group-data-[narrow]/card:grid-cols-1");
    document.documentElement.style.fontSize = "";
  });

  it("sizes what's written on the book with the book, so the finish's OUT stays off the page number", () => {
    const first = inn("me", [six(), out()]);
    handle.run = finished(first, inn("them", [six(), out()]), "draw");
    render(game());
    const stamp = within(book()).getByText("OUT");
    expect(stamp).toHaveClass("text-[length:calc(34px*var(--unzoom,1))]");
    expect(stamp.className).not.toMatch(/rem\]/);
  });

  it("writes on the book smaller by as much as Android's text size grows it, and rings the digit as drawn", async () => {
    // At 200% the page number was drawn twice its size and its ring, sized in em, was clipped.
    layOut(256, 32);
    const first = inn("me", [six(), out()]);
    handle.run = finished(first, inn("them", [six(), out()]), "draw");
    render(game());
    await afterLayout();
    expect(book().style.getPropertyValue("--unzoom")).toBe("0.5");
    const ring = book().querySelector("svg[viewBox='0 0 34 38']");
    expect(ring?.getAttribute("class")).toContain("h-[calc(1.15em/var(--unzoom,1))]");
    document.documentElement.style.fontSize = "";
  });

  it("keeps \"n balls\" just under the score if it ever wraps, not a score's line below", () => {
    handle.run = chasing(inn("them", [six(), four(), four(), out()]), [six()]);
    render(game());
    const balls = within(scorecard()).getByText("1 ball");
    expect(balls.parentElement).toHaveClass("flex", "flex-wrap", "items-baseline");
  });
});

describe("the balls row", () => {
  it("draws legal balls as circles, a no-ball as a small chip, and OUT dark", () => {
    handle.run = chasing(inn("me", [two(), noBall(), six(), out()]), []);
    render(game());
    const row = innings("Your innings");
    const balls = within(row).getAllByRole("listitem");
    expect(balls.map((ball) => ball.textContent)).toEqual(["22 runs", "nbNo ball", "66 runs", "OUTOut"]);
    const [runs, chip, , wicket] = balls;
    expect(runs).toHaveClass("rounded-full", "bg-paper", "text-primary-ink");
    expect(chip).toHaveClass("bg-muted", "h-[30px]");
    expect(wicket).toHaveClass("bg-ink");
    // A finished innings has no balls left to draw.
    expect(row.querySelectorAll("li[aria-hidden]")).toHaveLength(0);
  });

  it("says above the row whose innings it is, in words as well as ink", () => {
    handle.run = watching([four()]);
    const { rerender } = render(game());
    const caption = screen.getByText("Kavya's innings");
    expect(caption).not.toHaveClass("sr-only");
    expect(caption).toHaveClass("text-muted-foreground");
    const row = innings("Kavya's innings");
    expect(row).toHaveAttribute("aria-labelledby", caption.id);
    expect(caption.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    handle.run = chasing(inn("them", [four(), out()]), [six()]);
    rerender(game());
    expect(screen.getByText("Your innings")).not.toHaveClass("sr-only");
    expect(innings("Your innings")).toBeInTheDocument();
  });

  it("leaves a circle for each legal ball still to come", () => {
    handle.run = batting([two(), noBall(), four()]);
    render(game());
    const row = innings("Your innings");
    expect(within(row).getAllByRole("listitem")).toHaveLength(3);
    expect(row.querySelectorAll("li[aria-hidden]")).toHaveLength(4);
  });

  it("writes Kavya's balls in her ink", () => {
    handle.run = watching([four(), two()]);
    render(game());
    const [first] = within(innings("Kavya's innings")).getAllByRole("listitem");
    expect(first).toHaveClass("bg-paper", "text-ink");
    expect(first).not.toHaveClass("text-primary-ink");
  });
});

describe("the book", () => {
  it("shows the last ball still when you open the game: its page, its stamp, no turn", () => {
    motion.reduce = false;
    handle.run = batting([two(), six()]);
    render(game());
    expect(flips.turns).toHaveLength(0);
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(stamp("SIX")).toBeInTheDocument();
    expect(within(screen.getByTestId("right-page")).getByText("147")).toBeInTheDocument();
    expect(ring()).toBe("hsl(var(--primary))");
  });

  it("stamps the ball the server sent, whatever the page's last digit", () => {
    handle.run = batting([{ page: 146, result: "out", runs: 0 }]);
    render(game());
    expect(stamp("OUT")).toBeInTheDocument();
    expect(stamp("SIX")).not.toBeInTheDocument();
  });

  it("turns the page for a new ball: the stamp goes as it turns, the number lands at the end, then the stamp", () => {
    motion.reduce = false;
    arrive(batting([two()]), batting([two(), six()]));
    expect(pendingTurns()).toHaveLength(1);
    // Turning: the old page is still written, its stamp and ring gone.
    expect(book()).toHaveAccessibleName("Page 12. Two.");
    expect(stamp("TWO")).not.toBeInTheDocument();
    expect(stamp("SIX")).not.toBeInTheDocument();
    expect(ring()).toBeNull();
    // Nor has the score moved: it would give the ball away.
    expect(within(scorecard()).getByText("2")).toBeInTheDocument();
    expect(within(innings("Your innings")).getAllByRole("listitem")).toHaveLength(1);
    expect(openButton()).toBeDisabled();

    finishTurn();
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(stamp("SIX")).toBeInTheDocument();
    expect(ring()).toBe("hsl(var(--primary))");
    expect(within(scorecard()).getByText("8")).toBeInTheDocument();
    expect(within(innings("Your innings")).getAllByRole("listitem")).toHaveLength(2);
    expect(openButton()).toBeEnabled();
  });

  it("turns once for several balls at once, to the newest; the row has the rest", () => {
    motion.reduce = false;
    arrive(batting([two()]), batting([two(), four(), noBall(), six()]));
    expect(flips.turns).toHaveLength(1);
    finishTurn();
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(within(innings("Your innings")).getAllByRole("listitem")).toHaveLength(4);
  });

  it("turns again to the newest when another ball arrives mid-turn, and lands once", () => {
    motion.reduce = false;
    const { rerender } = arrive(watching([two()]), watching([two(), four()]));
    handle.run = watching([two(), four(), six()]);
    rerender(game());
    expect(pendingTurns()).toHaveLength(1);
    finishTurn();
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(pendingTurns()).toHaveLength(0);
  });

  it("turns Kavya's ball the same way, and writes it in her ink", () => {
    motion.reduce = false;
    arrive(watching([two()]), watching([two(), six()]));
    expect(pendingTurns()).toHaveLength(1);
    expect(stamp("TWO")).not.toBeInTheDocument();
    finishTurn();
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(ring()).toBe("hsl(var(--ink))");
    expect(stamp("SIX")).toHaveClass("text-ink");
    expect(stamp("SIX")).not.toHaveClass("text-primary-ink");
    expect(within(book()).getByText("6")).toHaveClass("text-ink");
  });

  it("writes your ball in your pen", () => {
    arrive(batting([two()]), batting([two(), six()]));
    expect(stamp("SIX")).toHaveClass("text-primary-ink");
    expect(within(book()).getByText("6")).toHaveClass("text-primary-ink");
  });

  it("stamps OUT in ink, whoever's out", () => {
    arrive(batting([two()]), chasing(inn("me", [two(), out()]), []));
    expect(stamp("OUT")).toHaveClass("text-ink");
  });

  it("with reduced motion, changes the page in place, without a turn", () => {
    arrive(batting([two()]), batting([two(), six()]));
    expect(flips.turns).toHaveLength(0);
    expect(book()).toHaveAccessibleName("Page 146. Six.");
    expect(stamp("SIX")).toBeInTheDocument();
  });

  it("with reduced motion, fades the new stamp in already crooked and full size: it never turns or grows", () => {
    arrive(batting([two()]), batting([two(), six()]));
    const style = (stamp("SIX") as HTMLElement).style;
    expect(style.opacity).toBe("0");
    expect(style.transform).toBe("rotate(-6deg)");
  });
});

describe("what's said as balls land", () => {
  it("announces each ball in a live region that was already there", () => {
    const { container, rerender } = arrive(batting([]), batting([six()]));
    const region = liveRegion(container);
    expect(said(container)).toBe("Ball 1. Page 146. Six.");

    handle.run = batting([six(), noBall()]);
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    // A no-ball isn't a ball: no number, and the total it moved on.
    expect(said(container)).toBe("Page 58. No ball. Total 7.");
  });

  it("numbers the balls as the scorecard counts them: a no-ball takes no number", () => {
    const { container, rerender } = arrive(batting([two()]), batting([two(), noBall()]));
    expect(said(container)).toBe("Page 58. No ball. Total 3.");
    handle.run = batting([two(), noBall(), four()]);
    rerender(game());
    expect(said(container)).toBe("Ball 2. Page 124. Four.");
    expect(within(scorecard()).getByText("2 balls")).toBeInTheDocument();
  });

  it("reads a second no-ball on the same page as a ball of its own", () => {
    const { container, rerender } = arrive(batting([two()]), batting([two(), noBall()]));
    expect(said(container)).toBe("Page 58. No ball. Total 3.");
    handle.run = batting([two(), noBall(), noBall()]);
    rerender(game());
    expect(said(container)).toBe("Page 58. No ball. Total 4.");
  });

  it("counts the out ball, as the scorecard does", () => {
    const { container } = arrive(batting([four(), six()]), chasing(inn("me", [four(), six(), out()]), []));
    expect(said(container)).toBe("Ball 3. Page 140. Out. Kavya needs 11 to win.");
    expect(within(scorecard()).getByText("3 balls")).toBeInTheDocument();
  });

  it("says every ball that came in with one turn of the page, oldest first", () => {
    motion.reduce = false;
    const { container } = arrive(batting([two()]), batting([two(), noBall(), four()]));
    expect(flips.turns).toHaveLength(1);
    finishTurn();
    expect(said(container)).toBe("Page 58. No ball. Total 3. Ball 2. Page 124. Four.");
  });

  it("announces a second ball on the same page as a ball of its own", () => {
    const { container, rerender } = arrive(batting([two()]), batting([two(), six()]));
    expect(said(container)).toBe("Ball 2. Page 146. Six.");
    handle.run = batting([two(), six(), six()]);
    rerender(game());
    expect(said(container)).toBe("Ball 3. Page 146. Six.");
  });

  it("announces the innings change with what the chaser needs", () => {
    const { container } = arrive(batting([six()]), chasing(inn("me", [six(), out()]), []));
    expect(said(container)).toBe("Ball 2. Page 140. Out. Kavya needs 7 to win.");
    expect(screen.getByText("Kavya needs 7 to win.")).toBeInTheDocument();
  });

  it("waits for the turn before saying anything", () => {
    motion.reduce = false;
    const { container } = arrive(watching([two()]), watching([two(), six()]));
    expect(said(container)).toBe("");
    finishTurn();
    expect(said(container)).toBe("Ball 2. Page 146. Six.");
  });

  it("says the game was ended when Kavya ends it after a ball you saw land", () => {
    const { container, rerender } = arrive(batting([two()]), batting([two(), six()]));
    expect(said(container)).toBe("Ball 2. Page 146. Six.");
    handle.run = cricket({ status: "completed", ended: true, completedAt: COMPLETED_AT, innings: [inn("me", [two(), six()])] });
    rerender(game());
    expect(said(container)).toBe("This game was ended. It won't count.");
  });

  it("says nothing about a ball that was already there when you opened the game", () => {
    handle.run = batting([two(), six()]);
    const { container } = render(game());
    expect(liveRegion(container)).not.toBeNull();
    expect(liveRegion(container)).toHaveTextContent("");
  });
});

describe("the finish", () => {
  it("is yours: the final scorecard, You take it., the last page, a gold stub, and no End game", () => {
    const first = inn("them", [six(), four(), two(), out()]);
    handle.run = finished(first, inn("me", [six(), six(), four()]), "me");
    render(game());
    const heading = screen.getByRole("heading", { name: "You take it." });
    const card = scorecard();
    const last = book();
    const stub = screen.getByText("You won");
    expect(card.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(last.compareDocumentPosition(stub) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(last).toHaveAccessibleName("Page 124. Four.");
    expect(within(card).getByText("16")).toHaveClass("text-primary-ink");
    expect(within(card).getByText("12")).toBeInTheDocument();
    const line = screen.getByText(/^Book Cricket · 16\sto\s12\s· /);
    expect(line.closest(".bg-marigold")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open the book" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is Kavya's when she took it, her runs first", () => {
    handle.run = finished(inn("me", [six(), four(), two(), out()]), inn("them", [six(), six(), two()]), "them");
    render(game());
    expect(screen.getByRole("heading", { name: "Kavya takes it." })).toBeInTheDocument();
    expect(screen.getByText("Kavya won")).toBeInTheDocument();
    expect(screen.getByText(/^Book Cricket · 14\sto\s12\s· /)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
  });

  it("is nobody's on a draw", () => {
    handle.run = finished(inn("me", [six(), four(), out()]), inn("them", [four(), six(), out()]), "draw");
    render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.getByText("A draw")).toBeInTheDocument();
    expect(screen.getByText(/^Book Cricket · 10\sto\s10\s· /)).toBeInTheDocument();
  });

  it("says a game that was ended won't count, and offers no End game", () => {
    handle.run = cricket({ status: "completed", ended: true, completedAt: COMPLETED_AT, innings: [inn("me", [two(), six()])] });
    const { container } = render(game());
    expect(screen.getAllByText("This game was ended. It won't count.").length).toBeGreaterThan(0);
    expect(liveRegion(container)).toHaveTextContent("This game was ended. It won't count.");
    expect(screen.queryByRole("heading", { name: /takes it/ })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open the book" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
  });

  it("is ended when the server says so, whatever else the run carries", () => {
    const first = inn("them", [six(), four(), out()]);
    handle.run = { ...finished(first, inn("me", [six(), six()]), "me"), ended: true };
    const { container } = render(game());
    expect(liveRegion(container)).toHaveTextContent("This game was ended. It won't count.");
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
  });

  it("lets the last ball land and be seen before the finish", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    motion.reduce = false;
    const first = inn("them", [six(), four(), out()]);
    const { container } = arrive(chasing(first, [six(), four()]), finished(first, inn("me", [six(), four(), two()]), "me"));
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    finishTurn();
    expect(stamp("TWO")).toBeInTheDocument();
    expect(screen.getByText("You won, 12 to 10.")).toBeInTheDocument();
    expect(said(container)).toBe("Ball 3. Page 12. Two. You take it.");
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(openButton()).toBeDisabled();

    act(() => vi.advanceTimersByTime(2000));
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(book()).toHaveAccessibleName("Page 12. Two.");
    expect(said(container)).toBe("Ball 3. Page 12. Two. You take it.");
  });

  it("leaves no timer behind when the game closes while the last ball is held", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    motion.reduce = false;
    const first = inn("them", [six(), four(), out()]);
    const { unmount } = arrive(chasing(first, [six(), four()]), finished(first, inn("me", [six(), four(), two()]), "me"));
    const before = vi.getTimerCount();
    finishTurn();
    expect(vi.getTimerCount()).toBe(before + 1);
    unmount();
    expect(vi.getTimerCount()).toBe(before);
  });

  it("with reduced motion, goes straight to the finish once the last ball is in", () => {
    const first = inn("them", [six(), four(), out()]);
    const { container } = arrive(chasing(first, [six()]), finished(first, inn("me", [six(), out()]), "them"));
    expect(screen.getByRole("heading", { name: "Kavya takes it." })).toBeInTheDocument();
    expect(book()).toHaveAccessibleName("Page 140. Out.");
    expect(said(container)).toBe("Ball 2. Page 140. Out. Kavya takes it.");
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
    handle.run = batting([two()]);
    render(game());
    await endFromMenu();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("stays, and says why, when ending fails", async () => {
    end.mockResolvedValue(null);
    handle.run = watching([two()]);
    const { rerender } = render(game());
    await endFromMenu();
    handle.error = "Couldn't end the game.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
    expect(screen.getByText("Kavya is batting.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ["batting", batting([two()])],
    ["watching Kavya bat", watching([two()])],
    ["in the chase", chasing(inn("them", [six(), out()]), [two()])],
    ["at the finish", finished(inn("me", [six(), out()]), inn("them", [six(), two()]), "them")],
    ["on an ended game", cricket({ status: "completed", ended: true, innings: [inn("me", [])] })],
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
