import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import { afterLayout, layOut } from "@/test/layout";
import type { Duo, NameFieldResult, NameGameRun, NameRound, ProfileId } from "@/types";
import { NameGame } from "./NameGame";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: { run: NameGameRun | undefined; error: string | null; refused: boolean; limit: null; busy: boolean } = {
  run: undefined,
  error: null,
  refused: false,
  limit: null,
  busy: false,
};
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter }) }));

const NOW = Date.parse("2026-11-21T18:00:00Z");
const COMPLETED_AT = Date.parse("2026-11-21T18:10:00Z");

function npat(over: Partial<NameGameRun> = {}): NameGameRun {
  return {
    id: "run-1",
    kind: "name_place_animal_thing",
    status: "inProgress",
    startedBy: "me",
    startedAt: 1,
    updatedAt: 1,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    rounds: [],
    sealed: [],
    partnerAnswered: [],
    openRound: null,
    openLetter: null,
    openedAt: null,
    totals: { mine: 0, theirs: 0 },
    winner: null,
    ...over,
  };
}

/** Round `n` opened (by you) at `openedAt`, on the server's clock. */
function writing(n: number, letter: string, openedAt: number, over: Partial<NameGameRun> = {}): NameGameRun {
  return npat({ openRound: n, openLetter: letter, openedAt, ...over });
}

/** A finished game, as the server sends it. */
function done(totals: NameGameRun["totals"], winner: NameGameRun["winner"]): NameGameRun {
  return npat({
    status: "completed",
    completedAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
    rounds: [M, K, S],
    totals,
    winner,
  });
}

const cell = (mine: string, mineScore: number, theirs: string, theirsScore: number): NameFieldResult => ({
  mine,
  mineScore,
  theirs,
  theirsScore,
});

/** M: you both wrote Maggi. 35 each. */
const M: NameRound = {
  letter: "M",
  fields: {
    name: cell("Meera", 10, "Manav", 10),
    place: cell("Mumbai", 10, "Manali", 10),
    animal: cell("Mongoose", 10, "Monkey", 10),
    thing: cell("Maggi", 5, "Maggi", 5),
  },
};

/** K: nothing the same, and Kavya left one blank. You 40, Kavya 20. */
const K: NameRound = {
  letter: "K",
  fields: {
    name: cell("Kabir", 10, "", 0),
    place: cell("Kochi", 10, "Kerala", 10),
    animal: cell("Koala", 10, "Kangaroo", 10),
    thing: cell("Kite", 10, "Ball", 0),
  },
};

/** S: you both wrote Sita (5 each), and both wrote Ball, which scored nothing. 25 each. */
const S: NameRound = {
  letter: "S",
  fields: {
    name: cell("Sita", 5, "Sita", 5),
    place: cell("Ball", 0, "Ball", 0),
    animal: cell("Snake", 10, "Swan", 10),
    thing: cell("Spoon", 10, "Sofa", 10),
  },
};

const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const onClose = vi.fn();
const onTalk = vi.fn();

function props(): ActivityScreenProps {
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
  };
}

const game = () => <NameGame {...props()} />;

const liveRegion = (container: HTMLElement) => container.querySelector('p.sr-only[aria-live="polite"]');
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const blank = { type: "names", name: "", place: "", animal: "", thing: "" } as const;

/** A row of the revealed sheet, by its field. */
const row = (label: string) => screen.getByRole("row", { name: new RegExp(`^${label}`) });

/** The visible line under the totals (the live region says it too). */
function totalsLine(text: string) {
  return screen.getByText((_, el) => el?.tagName === "P" && !el.classList.contains("sr-only") && el.textContent === text);
}

/** How far along its track the timer bar is drawn. */
function barScale(container: HTMLElement): number {
  const bar = container.querySelector<HTMLElement>("[data-timer-bar]");
  return Number(/scaleX\(([\d.]+)\)/.exec(bar?.style.transform ?? "")?.[1]);
}

/** Moves the clock and runs what's due, including the answers that settle. */
async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Lets a call that has already settled land. */
async function settle() {
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  answer.mockImplementation(async () => handle.run ?? null);
  end.mockResolvedValue({});
  handle.run = undefined;
  handle.error = null;
  handle.refused = false;
  handle.busy = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("opening a round", () => {
  it("never opens a round on its own: the first letter waits for a tap", () => {
    handle.run = npat();
    render(<StrictMode>{game()}</StrictMode>);
    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Round 1 of 3" })).toBeInTheDocument();
    expect(screen.getByText("Sixty seconds start when you see the letter.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show the letter" })).toBeEnabled();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("doesn't send anything when it comes back to a round already open", () => {
    handle.run = writing(1, "M", Date.now());
    render(<StrictMode>{game()}</StrictMode>);
    expect(screen.getByRole("heading", { name: "The letter is M" })).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("sends one open for a double tap", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = npat();
    render(<StrictMode>{game()}</StrictMode>);
    const show = screen.getByRole("button", { name: "Show the letter" });
    // Both taps land before the screen redraws.
    act(() => {
      show.click();
      show.click();
    });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1-open", { type: "open" });
  });

  it("shows the letter once the server has opened the round, and puts you in the first field", async () => {
    answer.mockImplementation(async () => {
      handle.run = writing(1, "M", Date.now());
      return handle.run;
    });
    handle.run = npat();
    const { container } = render(game());
    expect(screen.queryByText("M")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show the letter" }));
    await settle();
    expect(screen.getByRole("heading", { name: "The letter is M" })).toBeInTheDocument();
    expect(field("Name")).toHaveFocus();
    expect(liveRegion(container)).toHaveTextContent("The letter is M.");
    expect(screen.getByText("Round 1 of 3")).toBeInTheDocument();
  });

  it("opens the next round from Next letter on a sheet", () => {
    handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
    render(game());
    fireEvent.click(screen.getByRole("button", { name: "Next letter" }));
    expect(answer).toHaveBeenCalledWith("r2-open", { type: "open" });
  });

  it.each([
    ["before the first letter", npat(), "Show the letter"],
    ["on a sheet", npat({ rounds: [M], totals: { mine: 35, theirs: 35 } }), "Next letter"],
    ["while yours is sealed", npat({ sealed: [1] }), "Next letter"],
  ])("never shows a letter when the open fails %s, and says why", async (_, run, button) => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't open the next round.";
      return null;
    });
    handle.run = run;
    const { rerender } = render(game());
    fireEvent.click(screen.getByRole("button", { name: button }));
    await settle();
    rerender(game());
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Couldn't open the next round.");
    expect(alert.tagName).toBe("P");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^The letter is/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: button })).toBeEnabled();
  });
});

describe("the clock", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  it("takes the deadline from the middle of the open request, whatever the server's clock says", async () => {
    answer.mockImplementation((key: string) =>
      key === "r1-open"
        ? new Promise((resolve) =>
            setTimeout(() => {
              // The server's clock runs five minutes ahead of this phone's.
              handle.run = writing(1, "M", NOW + 300_000);
              resolve(handle.run);
            }, 2000),
          )
        : new Promise(() => {}),
    );
    handle.run = npat();
    render(game());
    fireEvent.click(screen.getByRole("button", { name: "Show the letter" }));
    await wait(2000);
    // Sent at 0 and back at 2 s: the server opened it at about 1 s on this phone's clock.
    expect(screen.getByRole("timer")).toHaveTextContent("59");
    await wait(58_999);
    expect(answer).toHaveBeenCalledOnce();
    await wait(1);
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenNthCalledWith(1, "r1-open", { type: "open" });
    expect(answer).toHaveBeenNthCalledWith(2, "r1", blank);
  });

  it("goes by the server's openedAt on a reload, clamped to sixty seconds", () => {
    handle.run = writing(1, "M", NOW + 300_000);
    const { unmount } = render(game());
    expect(screen.getByRole("timer")).toHaveTextContent("60");
    unmount();

    handle.run = writing(1, "M", NOW - 45_000);
    const { container } = render(game());
    expect(screen.getByRole("timer")).toHaveTextContent("15");
    expect(barScale(container)).toBeCloseTo(0.25);
    expect(answer).not.toHaveBeenCalled();
  });

  it("hands in at once when you come back after the deadline", async () => {
    handle.run = writing(2, "K", NOW - 10_000, { rounds: [M], totals: { mine: 35, theirs: 35 } });
    render(game());
    type("Name", "Kabir");
    // The phone slept: nothing ran while the tab was away.
    vi.setSystemTime(NOW + 70_000);
    expect(answer).not.toHaveBeenCalled();
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r2", { ...blank, name: "Kabir" });
  });

  it("hands in what's written at zero, once, and says so", async () => {
    answer.mockImplementation(async () => {
      handle.run = npat({ sealed: [1] });
      return handle.run;
    });
    handle.run = writing(1, "M", NOW);
    const { container } = render(game());
    type("Thing", "Maggi");
    await wait(59_000);
    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("timer")).toHaveTextContent("1");
    await wait(1000);
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", { ...blank, thing: "Maggi" });
    await wait(10_000);
    expect(answer).toHaveBeenCalledOnce();
    expect(liveRegion(container)).toHaveTextContent("Time's up. Your sheet is in.");
    expect(screen.getByText("Sealed. Waiting for Kavya's sheet.")).toBeInTheDocument();
  });

  it("tells screen readers the time at 30 and 10 seconds, not every second", async () => {
    handle.run = writing(1, "M", NOW);
    const { container } = render(game());
    const region = liveRegion(container);
    expect(region).toHaveTextContent("The letter is M.");
    expect(screen.getByRole("timer")).not.toHaveAttribute("aria-live", "polite");
    await wait(29_000);
    expect(screen.getByRole("timer")).toHaveTextContent("31");
    expect(region).toHaveTextContent("The letter is M.");
    await wait(1000);
    expect(region).toHaveTextContent("30 seconds left.");
    await wait(19_000);
    expect(screen.getByRole("timer")).toHaveTextContent("11");
    expect(region).toHaveTextContent("30 seconds left.");
    await wait(1000);
    expect(region).toHaveTextContent("10 seconds left.");
    expect(liveRegion(container)).toBe(region);
  });

  it("doesn't say thirty seconds are left when you come back with fewer", () => {
    handle.run = writing(1, "M", NOW - 35_000);
    const { container } = render(game());
    expect(liveRegion(container)).toHaveTextContent("The letter is M.");
  });

  it("runs the bar down in mor, a step a second under reduced motion", async () => {
    handle.run = writing(1, "M", NOW - 30_000);
    const { container } = render(game());
    expect(container.querySelector("[data-timer-bar]")).toHaveClass("bg-[hsl(var(--mor))]");
    expect(barScale(container)).toBeCloseTo(30 / 60);
    await wait(250);
    expect(barScale(container)).toBeCloseTo(30 / 60);
    await wait(750);
    expect(barScale(container)).toBeCloseTo(29 / 60);
  });

  it("holds the clock while its open is on its way, even when the round arrives first", async () => {
    let resolveOpen: (run: NameGameRun) => void = () => {};
    answer.mockImplementation((key: string) =>
      key === "r1-open"
        ? new Promise<NameGameRun>((resolve) => {
            resolveOpen = resolve;
          })
        : new Promise(() => {}),
    );
    handle.run = npat();
    const { container, rerender } = render(game());
    fireEvent.click(screen.getByRole("button", { name: "Show the letter" }));
    // The live event lands before the open's answer, from a server whose clock is two minutes behind.
    const opened = writing(1, "M", NOW - 120_000);
    handle.run = opened;
    rerender(game());
    expect(screen.getByRole("heading", { name: "The letter is M" })).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("60");
    expect(barScale(container)).toBe(1);
    await wait(2000);
    // No blank sheet went in on the server's clock.
    expect(answer).toHaveBeenCalledOnce();
    expect(screen.getByRole("timer")).toHaveTextContent("60");

    await act(async () => {
      resolveOpen(opened);
    });
    // Sent at 0 and answered at 2 s: due at 61 s on this phone's clock.
    expect(screen.getByRole("timer")).toHaveTextContent("59");
    await wait(29_000);
    expect(liveRegion(container)).toHaveTextContent("30 seconds left.");
    expect(answer).toHaveBeenCalledOnce();
  });

  it("says time's up once: not again when Kavya's sheet lands later", async () => {
    answer.mockImplementation(async () => {
      handle.run = npat({ sealed: [1] });
      return handle.run;
    });
    handle.run = writing(1, "M", NOW);
    const { container, rerender } = render(game());
    await wait(60_000);
    expect(liveRegion(container)).toHaveTextContent("Time's up. Your sheet is in.");

    await wait(120_000);
    handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
    rerender(game());
    expect(liveRegion(container)).toHaveTextContent("Round 1. Level. And you both wrote Maggi.");
    expect(liveRegion(container)).not.toHaveTextContent("Time's up");
  });

  it("says time's up with the sheet when the hand-in brings it back revealed", async () => {
    answer.mockImplementation(async () => {
      handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
      return handle.run;
    });
    handle.run = writing(1, "M", NOW);
    const { container } = render(game());
    await wait(60_000);
    expect(liveRegion(container)).toHaveTextContent(
      "Time's up. Your sheet is in. Round 1. Level. And you both wrote Maggi.",
    );
  });

  it("freezes the sheet at zero, and Hand it in sends it again as it stood, saying plainly when it didn't go", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't reach Campus Crush.";
      return null;
    });
    handle.run = writing(1, "M", NOW);
    const { rerender } = render(game());
    type("Thing", "Maggi");
    await wait(60_000);
    rerender(game());
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", { ...blank, thing: "Maggi" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Time's up, but your sheet didn't go in. Couldn't reach Campus Crush.",
    );
    for (const label of ["Name", "Place", "Animal", "Thing"]) expect(field(label)).toHaveAttribute("readonly");
    // Too late to add to it.
    type("Name", "Meera");
    expect(field("Name")).toHaveValue("");

    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    rerender(game());
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenLastCalledWith("r1", { ...blank, thing: "Maggi" });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Time's up, but your sheet didn't go in. Couldn't reach Campus Crush.",
    );
  });

  it("lets you change a sheet the server refused at zero, and hand it in again", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Phone numbers can't go in a free answer. Take that out and try again.";
      handle.refused = true;
      return null;
    });
    handle.run = writing(1, "M", NOW);
    const { rerender } = render(game());
    type("Name", "9876543210");
    type("Thing", "Maggi");
    await wait(60_000);
    rerender(game());
    expect(answer).toHaveBeenCalledOnce();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Time's up, but your sheet didn't go in. Phone numbers can't go in a free answer. Take that out and try again.",
    );
    for (const label of ["Name", "Place", "Animal", "Thing"]) expect(field(label)).not.toHaveAttribute("readonly");
    type("Name", "Meera");
    // Nothing goes in by itself a second time: you say when it's ready.
    await wait(5000);
    expect(answer).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer).toHaveBeenLastCalledWith("r1", { ...blank, name: "Meera", thing: "Maggi" });
  });

  it("hands in once when the clock runs out with your own hand-in on its way", async () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = writing(1, "M", NOW);
    render(game());
    type("Name", "Meera");
    await wait(59_500);
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    expect(answer).toHaveBeenCalledOnce();
    await wait(1000);
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", { ...blank, name: "Meera" });
  });

  it("hands in once when it comes back to a round already past its deadline, StrictMode and all", async () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = writing(1, "M", NOW - 120_000);
    render(<StrictMode>{game()}</StrictMode>);
    await settle();
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", blank);
  });
});

describe("writing", () => {
  it("doesn't hand in from Enter on the last field while a call is on its way", () => {
    handle.busy = true;
    handle.run = writing(1, "M", Date.now());
    render(game());
    type("Thing", "Maggi");
    fireEvent.keyDown(field("Thing"), { key: "Enter" });
    expect(answer).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Hand it in" })).toBeDisabled();
  });

  it("gives you four labelled paper fields that type at 16px and don't correct you", () => {
    handle.run = writing(1, "M", Date.now());
    render(game());
    for (const label of ["Name", "Place", "Animal", "Thing"]) {
      const input = field(label);
      expect(input).toHaveAttribute("maxlength", "40");
      expect(input).toHaveAttribute("autocomplete", "off");
      expect(input).toHaveAttribute("autocapitalize", "words");
      expect(input).toHaveAttribute("spellcheck", "false");
      expect(input).toHaveClass("text-[1rem]");
      expect(input.closest(".field-paper")).not.toBeNull();
      expect(screen.getByText(label, { selector: "label" })).toBeVisible();
    }
    // The letter stays in view in every empty field, even with the keyboard up.
    expect(field("Thing")).toHaveAttribute("placeholder", "M…");
    expect(field("Name")).toHaveAttribute("enterkeyhint", "next");
    expect(field("Animal")).toHaveAttribute("enterkeyhint", "next");
    expect(field("Thing")).toHaveAttribute("enterkeyhint", "done");
    expect(field("Name")).toHaveFocus();
  });

  it("moves to the next field on Enter, and hands in from the last", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = writing(1, "M", Date.now());
    render(game());
    type("Name", "Meera");
    fireEvent.keyDown(field("Name"), { key: "Enter" });
    expect(field("Place")).toHaveFocus();
    type("Place", "Mumbai");
    fireEvent.keyDown(field("Place"), { key: "Enter" });
    expect(field("Animal")).toHaveFocus();
    fireEvent.keyDown(field("Animal"), { key: "Enter" });
    expect(field("Thing")).toHaveFocus();
    expect(answer).not.toHaveBeenCalled();
    type("Thing", "Maggi");
    fireEvent.keyDown(field("Thing"), { key: "Enter" });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r1", { type: "names", name: "Meera", place: "Mumbai", animal: "", thing: "Maggi" });
  });

  it("hands in your sheet once for a double tap on Hand it in", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = writing(2, "K", Date.now(), { rounds: [M], totals: { mine: 35, theirs: 35 } });
    render(game());
    type("Name", "Kabir");
    type("Animal", "Koala");
    const handIn = screen.getByRole("button", { name: "Hand it in" });
    act(() => {
      handIn.click();
      handIn.click();
    });
    expect(answer).toHaveBeenCalledOnce();
    expect(answer).toHaveBeenCalledWith("r2", { ...blank, name: "Kabir", animal: "Koala" });
    expect(screen.getByText("Round 2 of 3")).toBeInTheDocument();
  });

  it("keeps your sheet, and says why, when handing in fails", async () => {
    answer.mockImplementation(async () => {
      handle.error = "Couldn't hand in your sheet.";
      return null;
    });
    handle.run = writing(1, "M", Date.now());
    const { rerender } = render(game());
    type("Name", "Meera");
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't hand in your sheet.");
    expect(field("Name")).toHaveValue("Meera");
    expect(screen.getByRole("button", { name: "Hand it in" })).toBeEnabled();
  });
});

describe("writing at Android's 200% text (it grows the words, not a rem width)", () => {
  it("keeps the seconds on one line, as wide as their digits rather than a fixed box", () => {
    handle.run = writing(1, "M", NOW - 1000);
    render(game());
    const timer = screen.getByRole("timer");
    expect(timer).toHaveClass("whitespace-nowrap", "min-w-[2ch]", "tabular-nums");
    expect(timer.className).not.toMatch(/(^|s)w-d/);
  });

  it("lets the margin grow with its widest label, so \"Animal\" never touches its line", () => {
    handle.run = writing(1, "M", NOW - 1000);
    render(game());
    const label = screen.getByText("Animal", { selector: "label" });
    expect(label).toHaveClass("min-w-[5.25rem]", "whitespace-nowrap", "pr-3");
    expect(label.className).not.toMatch(/(^|s)w-[5.25rem]/);
    // One column for all four labels, so the margin lines stay in line.
    expect(label.parentElement?.className).toContain("supports-[grid-template-columns:subgrid]:grid-cols-subgrid");
  });
});

describe("playing ahead", () => {
  it("waits for Kavya's sheet once yours is sealed, and lets you go on", () => {
    handle.run = npat({ sealed: [1] });
    render(game());
    expect(screen.getByText("Sealed. Waiting for Kavya's sheet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next letter" }));
    expect(answer).toHaveBeenCalledWith("r2-open", { type: "open" });
  });

  it("waits with nothing more to do once all three are in", () => {
    handle.run = npat({ sealed: [1, 2, 3] });
    render(game());
    expect(screen.getByText("All three in. Waiting for Kavya.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next letter" })).not.toBeInTheDocument();
  });

  it("keeps a sheet that lands while you write until you hand in", async () => {
    const at = Date.now();
    handle.run = writing(2, "K", at, { sealed: [1] });
    const { container, rerender } = render(game());
    type("Name", "Kabir");
    // Kavya hands in round 1 while you're on round 2.
    handle.run = writing(2, "K", at, { rounds: [M], totals: { mine: 35, theirs: 35 } });
    rerender(game());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(field("Name")).toHaveValue("Kabir");
    expect(field("Name")).toHaveFocus();
    expect(screen.getByRole("heading", { name: "The letter is K" })).toBeInTheDocument();

    answer.mockImplementation(async () => {
      handle.run = npat({ rounds: [M], sealed: [2], totals: { mine: 35, theirs: 35 } });
      return handle.run;
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    // The hook redraws the screen as the call settles.
    rerender(game());
    expect(screen.getByRole("heading", { name: "Round 1, the letter M" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Round 1 of 3")).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("Level. And you both wrote Maggi.");
    fireEvent.click(screen.getByRole("button", { name: "Next letter" }));
    expect(answer).toHaveBeenLastCalledWith("r3-open", { type: "open" });
  });

  it("shows the sheets that came in while you wrote, in order", async () => {
    const at = Date.now();
    handle.run = writing(3, "S", at, { sealed: [1, 2] });
    const { container, rerender } = render(game());
    handle.run = writing(3, "S", at, { rounds: [M, K], totals: { mine: 75, theirs: 55 } });
    rerender(game());
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    answer.mockImplementation(async () => {
      handle.run = npat({ rounds: [M, K], sealed: [3], totals: { mine: 75, theirs: 55 } });
      return handle.run;
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    // The hook redraws the screen as the call settles.
    rerender(game());
    expect(screen.getByRole("heading", { name: "Round 1, the letter M" })).toBeInTheDocument();
    // Its totals are as they stood after round 1.
    expect(liveRegion(container)).toHaveTextContent("Level. And you both wrote Maggi.");
    expect(screen.queryByRole("button", { name: "Next letter" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "See round 2" }));
    expect(screen.getByRole("heading", { name: "Round 2, the letter K" })).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You're ahead by 20.");
    expect(screen.getByText("All three in. Waiting for Kavya.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Next letter" })).not.toBeInTheDocument();
  });
});

describe("the sheet", () => {
  afterEach(() => {
  });

  /** The revealed sheet, laid out `width` px wide with the root's text drawn at `rootPx`. */
  async function sheetAt(width: number, rootPx: number): Promise<HTMLElement> {
    layOut(width, rootPx);
    handle.run = npat({ rounds: [K], totals: { mine: 40, theirs: 20 } });
    render(game());
    await afterLayout();
    return screen.getByRole("table").closest("[data-sheet]") as HTMLElement;
  }

  it("keeps three columns with room for them", async () => {
    expect(await sheetAt(383, 16)).not.toHaveAttribute("data-narrow");
  });

  it("stacks at Android's 200% text on the same phone, which doesn't change the rem a container query reads", async () => {
    expect(await sheetAt(383, 32)).toHaveAttribute("data-narrow");
  });

  it("stacks each row when the sheet is narrow: the field on top, then you and them", async () => {
    const sheet = await sheetAt(250, 16);
    expect(sheet).toHaveAttribute("data-narrow");
    expect(sheet).toHaveClass("group/sheet");
    const name = row("Name");
    expect(name.className).toContain("group-data-[narrow]/sheet:grid-cols-1");
    expect(sheet.querySelector("[data-margin]")?.className).toContain("group-data-[narrow]/sheet:hidden");
    // Stacked, each answer is named above it; the column heads stay for screen readers only.
    const [mine, theirs] = within(name).getAllByRole("cell");
    expect(within(mine as HTMLElement).getByText("You")).toHaveClass("hidden", "group-data-[narrow]/sheet:block");
    expect(within(theirs as HTMLElement).getByText("Kavya")).toHaveAttribute("aria-hidden", "true");
    expect(within(screen.getByRole("table")).getAllByRole("row")[0]?.className).toContain(
      "group-data-[narrow]/sheet:sr-only",
    );
    // Answers wrap between words, never every few letters.
    for (const cellEl of within(name).getAllByRole("cell")) {
      expect(cellEl.className).toContain("[overflow-wrap:break-word]");
      expect(cellEl.className).not.toContain("anywhere");
    }
  });

  it("lays the two sheets side by side: yours in your pen, Kavya's in ink, each with its points", () => {
    handle.run = npat({ rounds: [K], totals: { mine: 40, theirs: 20 } });
    render(game());
    const table = screen.getByRole("table");
    const [, you, kavya] = within(table).getAllByRole("columnheader");
    expect(you).toHaveTextContent("You");
    expect(you).toHaveClass("text-primary-ink");
    expect(kavya).toHaveTextContent("Kavya");
    expect(kavya).not.toHaveClass("text-primary-ink");

    const [mine, theirs] = within(row("Name")).getAllByRole("cell");
    // Heard as one run each: the answer, then its points.
    expect(mine).toHaveAccessibleName("Kabir, 10 points");
    expect(mine).toHaveClass("text-primary-ink");
    // Kavya left it blank.
    expect(theirs).toHaveAccessibleName("Nothing, 0 points");
    expect(theirs).toHaveClass("text-ink");
    expect(within(row("Place")).getAllByRole("cell")[1]).toHaveAccessibleName("Kerala, 10 points");
    expect(table.querySelector(".bg-marigold")).toBeNull();
  });

  it("marks a row marigold, words in ink, only where the server scored 5 for both of you", () => {
    handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
    const { unmount } = render(game());
    const thing = row("Thing");
    expect(thing.querySelector(".bg-marigold")).not.toBeNull();
    expect(within(thing).getByRole("rowheader")).toHaveAccessibleName("Thing, the same");
    for (const cellEl of within(thing).getAllByRole("cell")) {
      expect(cellEl).toHaveClass("text-ink");
      expect(cellEl).not.toHaveClass("text-primary-ink");
    }
    for (const other of ["Name", "Place", "Animal"]) expect(row(other).querySelector(".bg-marigold")).toBeNull();
    unmount();

    // Both wrote Ball, but it doesn't start with S: no points, so not the same.
    handle.run = npat({ rounds: [S], totals: { mine: 25, theirs: 25 } });
    render(game());
    expect(row("Name").querySelector(".bg-marigold")).not.toBeNull();
    expect(row("Place").querySelector(".bg-marigold")).toBeNull();
  });

  it.each([
    [npat({ rounds: [M], totals: { mine: 35, theirs: 35 } }), "Level. And you both wrote Maggi."],
    [npat({ rounds: [K], totals: { mine: 40, theirs: 20 } }), "You're ahead by 20."],
    [npat({ rounds: [M, K], totals: { mine: 55, theirs: 75 } }), "Kavya's ahead by 20."],
  ])("says truthfully where the totals stand", (run, line) => {
    handle.run = run;
    const { container } = render(game());
    expect(totalsLine(line)).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent(line);
  });

  it("shows the totals under the sheets, yours in your pen", () => {
    handle.run = npat({ rounds: [K], totals: { mine: 40, theirs: 20 } });
    render(game());
    const mine = screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "40You");
    expect(mine).toHaveClass("text-primary-ink");
    expect(screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "20Kavya")).not.toHaveClass(
      "text-primary-ink",
    );
  });

  it("offers to talk about the answer you both wrote, with an opener ready", () => {
    handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
    render(game());
    fireEvent.click(screen.getByRole("button", { name: "Talk about the Maggi" }));
    expect(setStarter).toHaveBeenCalledWith("duo-1", {
      context: "You both wrote Maggi for M.",
      text: "We both wrote Maggi. What made you think of it?",
    });
    expect(onTalk).toHaveBeenCalledOnce();
  });

  it("marks every row you both wrote, not only the first", () => {
    const twice: NameRound = {
      letter: "S",
      fields: {
        name: cell("Sita", 5, "Sita", 5),
        place: cell("Surat", 5, "surat", 5),
        animal: cell("Snake", 10, "Swan", 10),
        thing: cell("Spoon", 10, "Sofa", 10),
      },
    };
    handle.run = npat({ rounds: [twice], totals: { mine: 30, theirs: 30 } });
    render(game());
    expect(row("Name").querySelector(".bg-marigold")).not.toBeNull();
    expect(row("Place").querySelector(".bg-marigold")).not.toBeNull();
    expect(within(row("Place")).getByText(/the same/)).toBeInTheDocument();
    expect(row("Animal").querySelector(".bg-marigold")).toBeNull();
    expect(row("Thing").querySelector(".bg-marigold")).toBeNull();
    // The line and the talk still name the first.
    expect(totalsLine("Level. And you both wrote Sita.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Talk about Sita" })).toBeInTheDocument();
  });

  it("names the round in what it announces, so two sheets that read alike are both heard", async () => {
    const level = (letter: string): NameRound => ({
      letter,
      fields: {
        name: cell(`${letter}a`, 10, `${letter}e`, 10),
        place: cell(`${letter}i`, 10, `${letter}o`, 10),
        animal: cell(`${letter}u`, 10, `${letter}y`, 10),
        thing: cell(`${letter}aa`, 10, `${letter}ee`, 10),
      },
    });
    const at = Date.now();
    handle.run = writing(3, "S", at, { sealed: [1, 2] });
    const { container, rerender } = render(game());
    answer.mockImplementation(async () => {
      handle.run = npat({ rounds: [level("K"), level("P")], sealed: [3], totals: { mine: 80, theirs: 80 } });
      return handle.run;
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    rerender(game());
    // Both read "Level.": the round tells them apart, so the second is heard too.
    expect(liveRegion(container)?.textContent).toBe("Round 1. Level.");
    fireEvent.click(screen.getByRole("button", { name: "See round 2" }));
    expect(liveRegion(container)?.textContent).toBe("Round 2. Level.");
  });

  it("offers no talk when nothing was the same", () => {
    handle.run = npat({ rounds: [K], totals: { mine: 40, theirs: 20 } });
    render(game());
    expect(screen.queryByRole("button", { name: /^Talk about/ })).not.toBeInTheDocument();
  });

  it("shows the latest sheet as it stands when you come back, without playing it in", () => {
    motion.reduce = false;
    handle.run = npat({ rounds: [M, K], sealed: [3], totals: { mine: 75, theirs: 55 } });
    render(game());
    expect(screen.getByRole("heading", { name: "Round 2, the letter K" })).toBeInTheDocument();
    expect(screen.getByText("Round 2 of 3")).toBeInTheDocument();
    expect(screen.getByRole("table").closest("[data-sheet]")).not.toHaveStyle({ opacity: "0" });
  });

  it("plays a sheet in when it lands while you watch", async () => {
    motion.reduce = false;
    handle.run = npat({ sealed: [1] });
    const { rerender } = render(game());
    handle.run = npat({ rounds: [M], totals: { mine: 35, theirs: 35 } });
    rerender(game());
    const opacity = (screen.getByRole("table").closest("[data-sheet]") as HTMLElement).style.opacity;
    expect(Number(opacity)).toBeLessThan(0.01);
  });

  it("announces each sheet's totals line in a live region that was already there", async () => {
    handle.run = npat({ sealed: [1] });
    const { container, rerender } = render(game());
    const region = liveRegion(container);
    expect(region).not.toBeNull();
    handle.run = npat({ rounds: [K], totals: { mine: 40, theirs: 20 } });
    rerender(game());
    expect(liveRegion(container)).toBe(region);
    expect(region).toHaveTextContent("You're ahead by 20.");
  });
});

describe("the finish", () => {
  it("is yours: You take it., your total first on a gold stub, and no End game", () => {
    handle.run = done({ mine: 100, theirs: 80 }, "me");
    const { container } = render(game());
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(screen.getByText("You won")).toBeInTheDocument();
    const line = screen.getByText(/^Name Place Animal Thing · 100\sto\s80\s· /);
    expect(line.closest(".bg-marigold")).not.toBeNull();
    // The score never breaks across the stub's two lines.
    expect(line.textContent).toContain("100\u00a0to\u00a080");
    expect(liveRegion(container)).toHaveTextContent("You take it.");
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText(/^Round \d of 3$/)).not.toBeInTheDocument();

    expect(screen.getByText("Kept in your Duo.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    // Talk about it opens the chat with the game's starter: a row you both wrote the same.
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).toHaveBeenCalledWith("duo-1", expect.objectContaining({ text: expect.any(String) }));
    expect(onTalk).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is Kavya's when she took it, her total first", () => {
    handle.run = done({ mine: 55, theirs: 70 }, "them");
    render(game());
    expect(screen.getByRole("heading", { name: "Kavya takes it." })).toBeInTheDocument();
    expect(screen.getByText("Kavya won")).toBeInTheDocument();
    expect(screen.getByText(/^Name Place Animal Thing · 70\sto\s55\s· /)).toBeInTheDocument();
  });

  it("is nobody's on a draw", () => {
    handle.run = done({ mine: 60, theirs: 60 }, "draw");
    render(game());
    expect(screen.getByRole("heading", { name: "Nobody takes it." })).toBeInTheDocument();
    expect(screen.getByText("A draw")).toBeInTheDocument();
    expect(screen.getByText(/^Name Place Animal Thing · 60\sto\s60\s· /)).toBeInTheDocument();
  });

  it("says a game that was ended won't count, and offers no End game", () => {
    handle.run = npat({
      status: "completed",
      ended: true,
      completedAt: COMPLETED_AT,
      rounds: [M],
      totals: { mine: 35, theirs: 35 },
    });
    render(game());
    expect(screen.getAllByText("This game was ended. It won't count.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: /takes it/ })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
  });

  it("is ended when the server says so, whatever else the run carries", () => {
    handle.run = { ...done({ mine: 100, theirs: 80 }, "me"), ended: true };
    const { container } = render(game());
    expect(liveRegion(container)).toHaveTextContent("This game was ended. It won't count.");
    expect(screen.queryByRole("heading", { name: "You take it." })).not.toBeInTheDocument();
    expect(screen.queryByText("You won")).not.toBeInTheDocument();
  });

  it("comes after the last sheet when the game ends while you watch", async () => {
    const at = Date.now();
    handle.run = writing(3, "S", at, { rounds: [M, K], partnerAnswered: [3], totals: { mine: 75, theirs: 55 } });
    const { container, rerender } = render(game());
    answer.mockImplementation(async () => {
      handle.run = done({ mine: 100, theirs: 80 }, "me");
      return handle.run;
    });
    fireEvent.click(screen.getByRole("button", { name: "Hand it in" }));
    await settle();
    rerender(game());
    expect(screen.getByRole("heading", { name: "Round 3, the letter S" })).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You're ahead by 20. And you both wrote Sita.");
    expect(screen.queryByRole("button", { name: "Next letter" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See how it went" }));
    expect(screen.getByRole("heading", { name: "You take it." })).toBeInTheDocument();
    expect(liveRegion(container)).toHaveTextContent("You take it.");
    // That sheet was just on screen: the finish doesn't show it again.
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the last sheet under the heading when the game finished before you saw it", () => {
    motion.reduce = false;
    handle.run = done({ mine: 100, theirs: 80 }, "me");
    render(game());
    const heading = screen.getByRole("heading", { name: "You take it." });
    const table = screen.getByRole("table", { name: "Your sheet and Kavya's" });
    // Round 3's sheet (S: you both wrote Sita), between the heading and the totals.
    expect(within(row("Name")).getByRole("rowheader")).toHaveAccessibleName("Name, the same");
    expect(within(row("Animal")).getAllByRole("cell")[1]).toHaveAccessibleName("Swan, 10 points");
    expect(heading.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const totals = screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "100You");
    expect(table.compareDocumentPosition(totals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It wasn't seen live, so it's shown as it stands, never played in.
    expect(table.closest("[data-sheet]")).not.toHaveStyle({ opacity: "0" });
  });
});

describe("ending the game, and errors", () => {
  async function endFromMenu() {
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await settle();
    expect(end).toHaveBeenCalledOnce();
  }

  it("ends the game from the menu and leaves", async () => {
    handle.run = npat();
    render(game());
    await endFromMenu();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays on your sheet, and says why, when ending fails", async () => {
    end.mockResolvedValue(null);
    handle.run = writing(1, "M", Date.now());
    const { rerender } = render(game());
    type("Name", "Meera");
    await endFromMenu();
    // The hook keeps the failure; the screen shows it where you are.
    handle.error = "Couldn't end the game.";
    rerender(game());
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
    expect(field("Name")).toHaveValue("Meera");
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each([
    ["before the first letter", () => npat()],
    ["writing", () => writing(1, "M", Date.now())],
    ["looking at a sheet", () => npat({ rounds: [M], totals: { mine: 35, theirs: 35 } })],
    ["sealed", () => npat({ sealed: [1] })],
    ["with all three in", () => npat({ sealed: [1, 2, 3] })],
    ["at the finish", () => done({ mine: 100, theirs: 80 }, "me")],
    ["on an ended game", () => npat({ status: "completed", ended: true, rounds: [] })],
  ])("shows a failed call as plain text while %s", (_, run) => {
    handle.run = run();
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
