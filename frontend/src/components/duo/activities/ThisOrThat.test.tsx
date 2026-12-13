import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, ThisOrThatRun } from "@/types";
import type { PlanLimit } from "./ActivityShell";
import { ThisOrThat } from "./ThisOrThat";
import type { ActivityScreenProps } from "./types";

const motion = vi.hoisted(() => ({ reduce: true }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: { run: ThisOrThatRun | undefined; error: string | null; limit: PlanLimit | null; busy: boolean } = {
  run: undefined,
  error: null,
  limit: null,
  busy: false,
};
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

const setStarter = vi.fn();
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter }) }));

const seen = vi.hoisted(() => vi.fn());
vi.mock("./finishSeen", () => ({ markFinishSeen: seen }));

// Ten real cards, in the order a hand would deal them.
const HAND = [
  "tt-mountains",
  "tt-chai",
  "tt-plans",
  "tt-screen",
  "tt-sun",
  "tt-trip",
  "tt-read",
  "tt-bench",
  "tt-voice",
  "tt-class",
];

const hand = (over: Partial<ThisOrThatRun> = {}): ThisOrThatRun => ({
  id: "run-1",
  kind: "this_or_that",
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  questionIds: HAND,
  hand: true,
  rounds: [],
  sealed: [],
  partnerAnswered: [],
  partnerProgress: 0,
  ...over,
});

const sealed = (ids: readonly string[], flagOn?: string) =>
  ids.map((questionId) => ({ questionId, mine: 0 as const, flag: questionId === flagOn }));

const finished = (over: Partial<ThisOrThatRun> = {}): ThisOrThatRun =>
  hand({
    status: "completed",
    completedAt: Date.UTC(2026, 11, 12),
    partnerProgress: 10,
    moment: { id: "m-1", createdAt: 1 },
    rounds: HAND.map((questionId, i) => ({
      questionId,
      mine: 0,
      theirs: i === 1 ? 0 : 1, // one match: late-night chai
      mineFlag: false,
      theirsFlag: false,
    })),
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

const card = (name: string | RegExp) => screen.findByRole("group", { name });
/** The ring's pens on a half: its ink paths that aren't hidden. */
const ring = (half: HTMLElement) =>
  [...half.querySelectorAll("svg[data-ring] path")]
    .filter((path) => path.getAttribute("visibility") !== "hidden")
    .map((path) => path.getAttribute("stroke"));

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = true;
  answer.mockResolvedValue({});
  end.mockResolvedValue({});
  handle.run = hand();
  handle.error = null;
  handle.limit = null;
});

describe("answering a hand", () => {
  it("deals one card, its two sides as buttons, with no numbers and no Lock in", () => {
    render(<ThisOrThat {...props()} />);
    const mountains = screen.getByRole("group", { name: "Mountains or beaches?" });
    expect(within(mountains).getAllByRole("button").map((b) => b.textContent)).toEqual(["Mountains", "Beaches"]);
    expect(screen.getByRole("heading", { name: "Mountains or beaches?" })).toBeInTheDocument();
    expect(screen.queryByText(/Question|Lock in|of 10/)).toBeNull();
    expect(screen.getByRole("progressbar", { name: "Your cards" })).toHaveAttribute("aria-valuenow", "0");
  });

  it("picks with one tap: the ring inks, the pick goes to the server, and the next card is dealt", async () => {
    render(<ThisOrThat {...props()} />);
    const beaches = screen.getByRole("button", { name: "Beaches" });
    fireEvent.click(beaches);
    expect(ring(beaches)).toEqual(["hsl(var(--ink))", "hsl(var(--primary))"]);
    expect(answer).toHaveBeenCalledWith("tt-mountains", { type: "choice", choice: 1, flag: false });
    // A second tap on a picked card sends nothing.
    fireEvent.click(screen.getByRole("button", { name: "Mountains" }));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(await card("Late-night chai or morning coffee?")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Your cards" })).toHaveAttribute("aria-valuenow", "1");
  });

  it("has the next card ready under this one, blank and out of reach until it's dealt", async () => {
    const { container } = render(<ThisOrThat {...props()} />);
    const placed = () => [...container.querySelectorAll<HTMLElement>("[inert]")];
    const under = placed().find((el) => el.textContent?.includes("Late-night chai"));
    expect(under).toHaveAttribute("aria-hidden", "true");
    expect(within(under as HTMLElement).getByText("Late-night chai")).toHaveStyle({ opacity: "0" });
    fireEvent.click(screen.getByRole("button", { name: "Mountains" }));
    const chai = await card("Late-night chai or morning coffee?");
    // The same card, not a new one: only its place changed.
    expect(under).toContainElement(chai);
    expect(within(chai).getByText("Late-night chai")).toHaveStyle({ opacity: "1" });
    // The answered card leaves with its ring, and goes once the Deal is over.
    const left = placed().find((el) => el.textContent?.includes("Mountains")) as HTMLElement;
    expect(ring(left)).toHaveLength(2);
    await waitFor(() => expect(container).not.toHaveTextContent("Beaches"));
  });

  it("moves between the halves with ←/→, picks with Enter, and gives the next card focus", async () => {
    render(<ThisOrThat {...props()} />);
    const [mountains, beaches] = within(screen.getByRole("group", { name: "Mountains or beaches?" })).getAllByRole(
      "button",
    ) as [HTMLElement, HTMLElement];
    expect(mountains).toHaveAttribute("tabindex", "0");
    expect(beaches).toHaveAttribute("tabindex", "-1");
    mountains.focus();
    fireEvent.keyDown(mountains, { key: "ArrowRight" });
    expect(beaches).toHaveFocus();
    fireEvent.click(beaches); // what Enter does on a focused button
    const chai = await card("Late-night chai or morning coffee?");
    await waitFor(() => expect(within(chai).getByRole("button", { name: "Late-night chai" })).toHaveFocus());
  });

  it("sends picks one at a time, however fast they're made", async () => {
    let land: (value: unknown) => void = () => undefined;
    answer.mockImplementationOnce(() => new Promise((resolve) => (land = resolve)));
    render(<ThisOrThat {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Mountains" }));
    fireEvent.click(within(await card("Late-night chai or morning coffee?")).getByRole("button", { name: "Late-night chai" }));
    expect(answer).toHaveBeenCalledTimes(1);
    await act(async () => land({}));
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
    expect(answer).toHaveBeenLastCalledWith("tt-chai", { type: "choice", choice: 0, flag: false });
  });

  it("brings back a card whose pick didn't go through, and says why", async () => {
    answer.mockResolvedValueOnce(null);
    const { rerender } = render(<ThisOrThat {...props()} />);
    fireEvent.click(screen.getByRole("button", { name: "Mountains" }));
    handle.error = "Couldn't reach Campus Crush.";
    rerender(<ThisOrThat {...props()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't reach Campus Crush.");
    const again = await card("Mountains or beaches?");
    await waitFor(() => expect(ring(within(again).getByRole("button", { name: "Mountains" }))).toEqual([]));
    fireEvent.click(within(again).getByRole("button", { name: "Mountains" }));
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
  });

  it("flags one pick with \"I'll defend this\", then says which, and can't flag another", async () => {
    render(<ThisOrThat {...props()} />);
    const flag = screen.getByRole("button", { name: "I'll defend this" });
    expect(flag).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(flag);
    expect(flag).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Beaches" }));
    expect(answer).toHaveBeenCalledWith("tt-mountains", { type: "choice", choice: 1, flag: true });
    expect(screen.getByText("You'll defend beaches.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I'll defend this" })).toBeNull();
    fireEvent.click(within(await card("Late-night chai or morning coffee?")).getByRole("button", { name: "Morning coffee" }));
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(2));
    expect(answer).toHaveBeenLastCalledWith("tt-chai", { type: "choice", choice: 1, flag: false });
  });

  it("remembers a flag already used, from the server", () => {
    handle.run = hand({ sealed: sealed(["tt-mountains"], "tt-mountains") });
    render(<ThisOrThat {...props()} />);
    expect(screen.getByText("You'll defend mountains.")).toBeInTheDocument();
  });

  it("has no flag on a run from before the hand, and deals its cards all the same", () => {
    handle.run = hand({ hand: false, questionIds: HAND.slice(0, 5) });
    render(<ThisOrThat {...props()} />);
    expect(screen.getByRole("group", { name: "Mountains or beaches?" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "I'll defend this" })).toBeNull();
  });

  it("calls the last card the last one", () => {
    handle.run = hand({ sealed: sealed(HAND.slice(0, 9)) });
    render(<ThisOrThat {...props()} />);
    expect(screen.getByRole("group", { name: "Early morning class or late-night lab? Last one." })).toBeInTheDocument();
    expect(screen.getByText("Last one")).toBeInTheDocument();
  });

  it("shows how far the other person is, never which cards", () => {
    handle.run = hand({ partnerProgress: 4 });
    render(<ThisOrThat {...props()} />);
    expect(screen.getByRole("progressbar", { name: "Your cards" })).toHaveAttribute(
      "aria-valuetext",
      "0 of 10. Kavya has answered 4.",
    );
  });
});

describe("waiting", () => {
  beforeEach(() => {
    handle.run = hand({ status: "waitingForPartner", sealed: sealed(HAND) });
  });

  it("waits for someone in the game, with their live dot", () => {
    const { container } = render(<ThisOrThat {...props(true)} />);
    expect(screen.getByText("Done. Waiting for Kavya")).toBeInTheDocument();
    expect(container.querySelector(".bg-success")).not.toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });

  it("never says they're still to play once theirs is in, while your last pick is on its way", () => {
    handle.run = hand({ sealed: sealed(HAND), partnerProgress: 10 });
    render(<ThisOrThat {...props()} />);
    expect(screen.getByText("Both hands are in.")).toBeInTheDocument();
    expect(screen.queryByText(/plays theirs later|Waiting for/)).toBeNull();
  });

  it("says they play theirs later when they're not here, and leads back to the games", () => {
    render(<ThisOrThat {...props()} />);
    expect(screen.getByText("Kavya plays theirs later")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the reveal", () => {
  it("prints the strip, then the headline, the kept stub and the ways on", async () => {
    handle.run = finished();
    render(<ThisOrThat {...props()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Revealing");
    const rows = within(await screen.findByRole("list", { name: "How each card went" })).getAllByRole("listitem");
    expect(rows).toHaveLength(10);
    expect(rows[0]).toHaveTextContent("Mountains or beaches? You: Mountains. Kavya: Beaches.");
    expect(rows[1]).toHaveTextContent("You both picked the same: Late-night chai.");
    expect(rows[1]?.querySelector("[data-punch]")).not.toBeNull();
    expect(rows[0]?.querySelector("[data-punch]")).toBeNull();
    const line = await screen.findByRole("heading", { name: "You both picked late-night chai." });
    await waitFor(() => expect(line).toBeVisible());
    expect(screen.getByText("Kept in your Duo.")).toBeInTheDocument();
    expect(seen).toHaveBeenCalledWith("run-1");

    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(setStarter).toHaveBeenCalledWith("duo-1", {
      context: "You both picked late-night chai.",
      text: "Which chai spot is your favourite?",
    });
    expect(onTalk).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(restart).toHaveBeenCalled();
  });

  it("names each side so it makes sense without its question", async () => {
    const run = finished();
    run.rounds[0] = { questionId: "tt-own-playlist-or-friends", mine: 0, theirs: 1, mineFlag: false, theirsFlag: false };
    run.rounds[2] = { questionId: "tt-station-snacks-or-tiffin", mine: 0, theirs: 1, mineFlag: false, theirsFlag: false };
    handle.run = run;
    render(<ThisOrThat {...props()} />);
    const list = await screen.findByRole("list", { name: "How each card went" });
    // The cards say "My playlist" and "Own tiffin".
    expect(list).toHaveTextContent("You: Your own playlist. Kavya: A friend's playlist.");
    expect(list).toHaveTextContent("You: Station snacks. Kavya: Their own tiffin.");
  });

  it("leads with their stand, and says in the row who will defend what", async () => {
    const run = finished({ moment: null });
    run.rounds[3] = { questionId: "tt-screen", mine: 0, theirs: 1, mineFlag: false, theirsFlag: true };
    handle.run = run;
    render(<ThisOrThat {...props()} />);
    const line = await screen.findByRole("heading", { name: "Kavya will die on the hill of series." });
    await waitFor(() => expect(line).toBeVisible());
    expect(screen.getByText(/Movies or series\? You: Movies\. Kavya: Series\. Kavya will defend theirs\./)).toBeInTheDocument();
    // No moment kept: no stub, and it doesn't say one was.
    expect(screen.queryByText("Kept in your Duo.")).toBeNull();
  });

  it("skips the 3·2·1 and the print with a tap, to the finish as it stands", async () => {
    motion.reduce = false;
    handle.run = finished();
    const { container } = render(<ThisOrThat {...props()} />);
    expect(screen.queryByRole("list", { name: "How each card went" })).toBeNull();
    fireEvent.click(screen.getByRole("status"));
    expect(screen.getByRole("heading", { name: "You both picked late-night chai." })).toBeVisible();
    // The roll is there whole, not on its way out.
    expect(container.querySelector("[data-slot]")).toHaveStyle({ transform: "translateY(0%)", transition: "none" });
    expect(screen.getByRole("button", { name: "Back to games" })).toBeInTheDocument();
  });

  it("keeps the ways on out of reach until the strip has printed", () => {
    vi.useFakeTimers();
    try {
      motion.reduce = false;
      handle.run = finished();
      render(<ThisOrThat {...props()} />);
      const tick = () => act(() => vi.advanceTimersByTime(50));
      for (let i = 0; i < 60 && !screen.queryByRole("list", { name: "How each card went" }); i += 1) tick();
      const rematch = screen.getByRole("button", { name: "Rematch", hidden: true });
      expect(rematch.closest("[inert]")).not.toBeNull();
      for (let i = 0; i < 20; i += 1) tick();
      expect(rematch.closest("[inert]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("says a game ended early won't count", () => {
    handle.run = hand({ status: "completed", ended: true });
    render(<ThisOrThat {...props()} />);
    expect(screen.getAllByText("This game was ended. It won't count.").length).toBeGreaterThan(0);
    expect(screen.queryByRole("list", { name: "How each card went" })).toBeNull();
  });
});
