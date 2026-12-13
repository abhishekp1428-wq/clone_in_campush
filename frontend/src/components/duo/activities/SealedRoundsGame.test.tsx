import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, NeverHaveIEverRun, ProfileId, WhoMoreLikelyRun } from "@/types";
import type { PlanLimit } from "./ActivityShell";
import { LikelyGame } from "./LikelyGame";
import { NeverGame } from "./NeverGame";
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
  run: WhoMoreLikelyRun | NeverHaveIEverRun | undefined;
  error: string | null;
  limit: PlanLimit | null;
  busy: boolean;
} = { run: undefined, error: null, limit: null, busy: false };
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

// Talk about it puts the game's starter in the chat draft.
const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter }) }));

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  partnerAnswered: [] as string[],
};
const likelyRun = (over: Partial<WhoMoreLikelyRun> = {}): WhoMoreLikelyRun => ({
  ...base,
  kind: "who_more_likely",
  questionIds: ["wml-proxy-attendance", "wml-2am-maggi"],
  rounds: [],
  sealed: [],
  ...over,
});
const neverRun = (over: Partial<NeverHaveIEverRun> = {}): NeverHaveIEverRun => ({
  ...base,
  kind: "never_have_i_ever",
  questionIds: ["nhie-bunked-lab-film"],
  rounds: [],
  sealed: [],
  ...over,
});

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

/** The pens drawn round an option: its ink paths that aren't hidden. */
function pens(option: HTMLElement): string[] {
  const wrapper = option.parentElement as HTMLElement;
  return [...wrapper.querySelectorAll("path")]
    .filter((path) => path.getAttribute("visibility") !== "hidden")
    .map((path) => path.getAttribute("stroke") ?? "");
}

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  answer.mockResolvedValue({});
  end.mockResolvedValue({});
  handle.run = undefined;
  handle.error = null;
  handle.limit = null;
  handle.busy = false;
});

describe("the sealed rounds loop", () => {
  it("makes Lock in and Next question the rani action, and dims Lock in while it can't be used", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { rerender } = render(<LikelyGame {...props()} />);
    const locked = screen.getByRole("button", { name: "Locked in" });
    expect(locked).toHaveClass("bg-primary", "disabled:opacity-45");
    expect(locked.className).not.toMatch(/bg-paper|bg-white/);
    handle.run = likelyRun({ rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "me" }] });
    rerender(<LikelyGame {...props()} />);
    expect(await screen.findByRole("button", { name: "Next question" })).toHaveClass("bg-primary");
  });

  it("draws each ring outside its card, starting on the right, away from the label", () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "them" }] });
    render(<LikelyGame {...props()} />);
    const kavya = screen.getByRole("radio", { name: /Kavya/ });
    const ring = (kavya.parentElement as HTMLElement).querySelector("svg[data-ring]") as SVGSVGElement;
    // The card measures 300 x 80 before layout; the ring's box is 6px bigger all round, and sits 6px out.
    // In px, like its size, so it stays 6px out at any text size.
    expect(ring.style.left).toBe("-6px");
    expect(ring.style.top).toBe("-6px");
    expect(ring.style.width).toBe("312px");
    expect(ring.style.height).toBe("92px");
    for (const path of ring.querySelectorAll("path")) {
      const [x] = (path.getAttribute("d") ?? "").replace(/^M\s*/, "").split(/\s+/).map(Number);
      expect(x).toBeGreaterThan(312 / 2);
    }
  });

  it("keeps Lock in off until you pick, then seals the pick", async () => {
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    const lock = screen.getByRole("button", { name: "Lock in" });
    expect(lock).toBeDisabled();
    expect(screen.getByRole("heading", { name: "Who's more likely to mark proxy for the whole bench?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Kavya/ }));
    expect(lock).toBeEnabled();
    expect(pens(screen.getByRole("radio", { name: /Kavya/ }))).toEqual(["hsl(var(--primary))"]);
    fireEvent.click(lock);
    expect(answer).toHaveBeenCalledWith("wml-proxy-attendance", { type: "point", at: "them" });
  });

  it("seals one answer for a double tap on Lock in", () => {
    answer.mockReturnValue(new Promise(() => {}));
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    fireEvent.click(screen.getByRole("radio", { name: /Kavya/ }));
    const lock = screen.getByRole("button", { name: "Lock in" });
    // Both taps land before the screen redraws.
    act(() => {
      lock.click();
      lock.click();
    });
    expect(answer).toHaveBeenCalledOnce();
  });

  it("opens on the error, with Try again, when the game couldn't start", () => {
    handle.error = "Couldn't open the game.";
    render(<LikelyGame {...props()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't open the game.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(restart).toHaveBeenCalledOnce();
  });

  it("says the plan's allowance is spent in the server's words, with no retry", () => {
    handle.error = "That's this week's games.";
    handle.limit = { title: "That's this week's games.", detail: "Crush+ plays as many as you like." };
    render(<LikelyGame {...props()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("That's this week's games.");
    expect(screen.getByText("Crush+ plays as many as you like.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("words the wait by whether Kavya is here now", () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { unmount } = render(<LikelyGame {...props(true)} />);
    expect(screen.getByText("Kavya is choosing…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Locked in" })).toBeDisabled();
    unmount();
    render(<LikelyGame {...props(false)} />);
    expect(screen.getByText("Waiting for Kavya")).toBeInTheDocument();
  });

  it("counts down, then shows both picks with their own pens", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { rerender } = render(<LikelyGame {...props(true)} />);
    handle.run = likelyRun({
      rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }],
    });
    rerender(<LikelyGame {...props(true)} />);
    await screen.findByRole("button", { name: "Next question" });
    const you = screen.getByRole("radio", { name: /You/ });
    const kavya = screen.getByRole("radio", { name: /Kavya/ });
    expect(pens(you)).toEqual(["hsl(var(--primary))"]);
    expect(pens(kavya)).toEqual(["hsl(var(--ink))"]);
  });

  it("counts down in a clipped band below the options, never over their labels (Ruling 21)", () => {
    motion.reduce = false;
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { rerender } = render(<LikelyGame {...props(true)} />);
    handle.run = likelyRun({ rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }] });
    rerender(<LikelyGame {...props(true)} />);

    const status = screen.getByText("Revealing").closest('[role="status"]') as HTMLElement;
    const group = screen.getByRole("radiogroup");
    expect(within(status).getByText("3")).toHaveClass("text-marigold");
    // Outside the options and after them: no digit lands on "You" or on Kavya's name.
    expect(group.contains(status)).toBe(false);
    expect(group.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const option of screen.getAllByRole("radio")) expect(option.contains(status)).toBe(false);
    // The stamp arrives at 2.2x: the band clips it, and is taller than the landed 7rem digit.
    const band = status.parentElement as HTMLElement;
    expect(band).toHaveClass("relative", "overflow-hidden", "min-h-[7.5rem]");
    expect(band.contains(group)).toBe(false);
  });

  it("circles both pens on one option when you agree", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "them" }] });
    const { rerender } = render(<LikelyGame {...props()} />);
    handle.run = likelyRun({
      rounds: [{ questionId: "wml-proxy-attendance", mine: "them", theirs: "them" }],
    });
    rerender(<LikelyGame {...props()} />);
    await screen.findByRole("button", { name: "Next question" });
    expect(pens(screen.getByRole("radio", { name: /Kavya/ })).sort()).toEqual([
      "hsl(var(--ink))",
      "hsl(var(--primary))",
    ]);
    expect(pens(screen.getByRole("radio", { name: /You/ }))).toEqual([]);
  });

  it("lists the rounds when it's over", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-2am-maggi", mine: "me" }] });
    const { rerender } = render(<LikelyGame {...props()} />);
    handle.run = likelyRun({
      status: "completed",
      rounds: [
        { questionId: "wml-proxy-attendance", mine: "me", theirs: "me" },
        { questionId: "wml-2am-maggi", mine: "me", theirs: "them" },
      ],
    });
    rerender(<LikelyGame {...props()} />);
    fireEvent.click(await screen.findByRole("button", { name: "See how it went" }));
    expect(screen.getByText("Who's more likely to mark proxy for the whole bench?")).toBeInTheDocument();
    expect(screen.getByText("You both said you.")).toBeInTheDocument();
    expect(screen.getByText("Who's more likely to finish a whole Maggi at 2 AM?")).toBeInTheDocument();
    expect(screen.getByText("You each pointed at yourselves.")).toBeInTheDocument();
    // One ruled sheet, a numbered row a question.
    const sheet = screen.getByRole("list", { name: "How each question went" });
    expect(sheet.tagName).toBe("OL");
    expect(within(sheet).getAllByRole("listitem")).toHaveLength(2);
    expect(sheet.closest("[data-sheet]")).toHaveClass("bg-paper");
    // Talk about it opens the chat with the game's starter (the round you agreed on).
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).toHaveBeenCalledWith("duo-1", expect.objectContaining({ context: "You both said you." }));
    expect(onTalk).toHaveBeenCalledOnce();
    // The same ways on as every game's finish: a rematch, and back.
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("ends the game from the menu and leaves", async () => {
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    expect(end).toHaveBeenCalledOnce();
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  async function failedEnd() {
    end.mockResolvedValue(null);
    handle.error = "Couldn't end the game.";
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await waitFor(() => expect(end).toHaveBeenCalled());
  }

  it("shows a failed end during the reveal", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { rerender } = render(<LikelyGame {...props()} />);
    handle.run = likelyRun({ rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }] });
    rerender(<LikelyGame {...props()} />);
    await screen.findByRole("button", { name: "Next question" });
    handle.error = "Couldn't end the game.";
    rerender(<LikelyGame {...props()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
  });

  it("shows a failed end while waiting with nothing left to answer", async () => {
    handle.run = likelyRun({
      questionIds: ["wml-proxy-attendance"],
      rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }],
    });
    handle.error = "Couldn't end the game.";
    render(<LikelyGame {...props()} />);
    expect(screen.getByText("Waiting for Kavya.")).toBeInTheDocument();
    await failedEnd();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't end the game.");
  });

  it("offers no End game on a finished run, and opens it on the summary", () => {
    handle.run = likelyRun({
      status: "completed",
      rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "me" }],
    });
    handle.error = "Something went wrong.";
    render(<LikelyGame {...props()} />);
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.getByText("You both said you.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong.");
  });

  it("stays on the game when ending fails", async () => {
    end.mockResolvedValue(null);
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Game menu" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    fireEvent.click(screen.getByRole("button", { name: "End game" }));
    await waitFor(() => expect(end).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the options as a radio group", () => {
  it("moves the pick with the arrow keys and keeps one tab stop", () => {
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    const you = screen.getByRole("radio", { name: /You/ });
    const kavya = screen.getByRole("radio", { name: /Kavya/ });
    expect(you).toHaveAttribute("tabindex", "0");
    expect(kavya).toHaveAttribute("tabindex", "-1");
    const group = screen.getByRole("radiogroup");
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(you).toHaveAttribute("aria-checked", "true");
    fireEvent.keyDown(group, { key: "ArrowDown" });
    expect(kavya).toHaveAttribute("aria-checked", "true");
    expect(kavya).toHaveAttribute("tabindex", "0");
    expect(kavya).toHaveFocus();
    fireEvent.keyDown(group, { key: "ArrowUp" });
    expect(you).toHaveAttribute("aria-checked", "true");
  });

  it("shows a restored sealed pick as checked", () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "them" }] });
    render(<LikelyGame {...props()} />);
    expect(screen.getByRole("radio", { name: /Kavya/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /You/ })).toHaveAttribute("aria-checked", "false");
  });

  it("announces the reveal in a live region that was already there", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] });
    const { rerender, container } = render(<LikelyGame {...props()} />);
    const region = container.querySelector('p.sr-only[aria-live="polite"]');
    expect(region).toHaveTextContent("");
    handle.run = likelyRun({ rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }] });
    rerender(<LikelyGame {...props()} />);
    await screen.findByRole("button", { name: "Next question" });
    expect(container.querySelector('p.sr-only[aria-live="polite"]')).toBe(region);
    expect(region).toHaveTextContent("You each pointed at yourselves.");
  });

  it("treats a pick it does not know as no pick", () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: true as never }] });
    render(<LikelyGame {...props()} />);
    expect(screen.getByRole("radio", { name: /You/ })).toHaveAttribute("aria-checked", "false");
  });
});

describe("Never Have I Ever", () => {
  it("offers I have and Never, and seals a boolean", () => {
    handle.run = neverRun();
    render(<NeverGame {...props()} />);
    expect(screen.getByRole("heading", { name: "Never have I ever bunked a lab to watch a film" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "I have" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    expect(answer).toHaveBeenCalledWith("nhie-bunked-lab-film", { type: "have", have: true });
  });

  async function revealed(mine: boolean, theirs: boolean) {
    handle.run = neverRun({ sealed: [{ questionId: "nhie-bunked-lab-film", mine }] });
    const { rerender } = render(<NeverGame {...props()} />);
    handle.run = neverRun({ rounds: [{ questionId: "nhie-bunked-lab-film", mine, theirs }] });
    rerender(<NeverGame {...props()} />);
    await screen.findByRole("button", { name: /Next question|See how it went/ });
  }

  it("asks for the story only when someone has", async () => {
    await revealed(false, true);
    expect(screen.getAllByText("Kavya has. You haven't.").length).toBeGreaterThan(0);
    expect(screen.getByText("Which film is worth bunking a lab for?")).toBeInTheDocument();
    const never = screen.getByRole("radio", { name: "Never" });
    const have = screen.getByRole("radio", { name: "I have" });
    expect(pens(never)).toEqual(["hsl(var(--primary))"]);
    expect(pens(have)).toEqual(["hsl(var(--ink))"]);
  });

  it("reads the starter once, after the reveal, from the live region", async () => {
    await revealed(false, true);
    const live = document.querySelector('p.sr-only[aria-live="polite"]');
    expect(live).toHaveTextContent("Kavya has. You haven't. Which film is worth bunking a lab for?");
    // The copy on screen is for the eye only, like the reveal line above it.
    expect(screen.getByText("Which film is worth bunking a lab for?")).toHaveAttribute("aria-hidden", "true");
  });

  it("has no starter when neither has", async () => {
    await revealed(false, false);
    expect(screen.getAllByText("Neither of you has.").length).toBeGreaterThan(0);
    expect(screen.queryByText("Which film is worth bunking a lab for?")).not.toBeInTheDocument();
    expect(within(screen.getByRole("radiogroup")).getAllByRole("radio")).toHaveLength(2);
  });
});

describe("a game that was ended", () => {
  const ENDED = "This game was ended. It won't count.";
  const endedBy = <T extends WhoMoreLikelyRun | NeverHaveIEverRun>(run: T): T => ({
    ...run,
    status: "completed",
    ended: true,
    completedAt: 5,
    updatedAt: 5,
    version: 9,
  });

  /** Says it in the live region too, and offers Rematch, Talk about it and Back to games, with no menu. */
  function expectEndedScreen() {
    const lines = screen.getAllByText(ENDED);
    expect(lines.some((line) => line.getAttribute("aria-live") === "polite")).toBe(true);
    expect(screen.queryByRole("button", { name: "Game menu" })).not.toBeInTheDocument();
    expect(screen.queryByText("That's all of them.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lock/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Talk about it" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  }

  it("says so when Kavya ends it while your answer waits for hers", async () => {
    handle.run = neverRun();
    const { rerender } = render(<NeverGame {...props(true)} />);
    fireEvent.click(screen.getByRole("radio", { name: "I have" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock in" }));
    await screen.findByRole("button", { name: "Locked in" });
    // The server still lists your sealed answer on the ended run.
    handle.run = endedBy(neverRun({ sealed: [{ questionId: "nhie-bunked-lab-film", mine: true }] }));
    rerender(<NeverGame {...props(true)} />);
    expect(screen.queryByText("Kavya is choosing…")).not.toBeInTheDocument();
    expectEndedScreen();
  });

  it("says so when it's opened with your answer still sealed", () => {
    handle.run = endedBy(likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "me" }] }));
    render(<LikelyGame {...props()} />);
    expectEndedScreen();
  });

  it("says so, not that it's all done, when nothing was answered", () => {
    handle.run = endedBy(likelyRun());
    render(<LikelyGame {...props()} />);
    expectEndedScreen();
  });

  it("says so after some rounds were revealed", () => {
    handle.run = endedBy(
      neverRun({
        questionIds: ["nhie-bunked-lab-film", "nhie-library-nap"],
        rounds: [{ questionId: "nhie-bunked-lab-film", mine: true, theirs: true }],
      }),
    );
    render(<NeverGame {...props()} />);
    expectEndedScreen();
    expect(screen.queryByText("Which film is worth bunking a lab for?")).not.toBeInTheDocument();
  });
});
