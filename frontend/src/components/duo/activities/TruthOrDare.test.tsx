import { fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, TodTurn, TruthOrDareRun } from "@/types";
import { TruthOrDare } from "./TruthOrDare";
import type { ActivityScreenProps } from "./types";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

// The answer the screen sends never resolves until the test says so: a second tap
// in that time must not send again.
let release: () => void = () => undefined;
const answer = vi.fn(() => new Promise<null>((resolve) => (release = () => resolve(null))));
const handle: { run: TruthOrDareRun | undefined; error: string | null } = { run: undefined, error: null };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, limit: null, busy: false, answer, end: vi.fn(), restart: vi.fn() }),
}));
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter: vi.fn() }) }));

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
};
const CARD = "A test card, not from the deck?";
const turn = (over: Partial<TodTurn>): TodTurn => ({
  number: 1,
  by: "me",
  choice: "truth",
  card: CARD,
  outcome: null,
  text: null,
  ...over,
});
const run = (over: Partial<TruthOrDareRun>): TruthOrDareRun => ({
  ...base,
  kind: "truth_or_dare",
  turns: [],
  turn: "me",
  turnNumber: 1,
  ...over,
});
const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);

function show(r: TruthOrDareRun) {
  handle.run = r;
  const props: ActivityScreenProps = {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    live: false,
    onClose: vi.fn(),
    onTalk: vi.fn(),
  };
  return render(<TruthOrDare {...props} />);
}

beforeEach(() => {
  answer.mockClear();
  handle.error = null;
});

describe("Truth or Dare", () => {
  it("offers the turn's player two chits", () => {
    show(run({}));
    expect(screen.getByText("Truth or dare?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Truth/ }));
    expect(answer).toHaveBeenCalledWith("t1-pick", { type: "tod_pick", choice: "truth" });
  });

  it("sends a double tap once", () => {
    show(run({}));
    const dare = screen.getByRole("button", { name: /Dare/ });
    fireEvent.click(dare);
    fireEvent.click(dare);
    expect(answer).toHaveBeenCalledTimes(1);
    release();
  });

  it("needs 3 characters to send a truth, and trims it", () => {
    show(run({ turns: [turn({})] }));
    expect(screen.getByText(CARD)).toBeInTheDocument();
    const send = screen.getByRole("button", { name: "Send" });
    const box = screen.getByLabelText("Your answer");
    fireEvent.change(box, { target: { value: " hi " } });
    expect(send).toBeDisabled();
    fireEvent.change(box, { target: { value: "  Your laugh.  " } });
    fireEvent.click(send);
    expect(answer).toHaveBeenCalledWith("t1", { type: "tod_reply", outcome: "answered", text: "Your laugh." });
  });

  it("always offers skip, as large as the other choice", () => {
    show(run({ turns: [turn({})] }));
    const skip = screen.getByRole("button", { name: "Skip" });
    const send = screen.getByRole("button", { name: "Send" });
    expect(skip.className.split(" ").filter((c) => c.startsWith("min-h"))).toEqual(
      send.className.split(" ").filter((c) => c.startsWith("min-h")),
    );
    fireEvent.click(skip);
    expect(answer).toHaveBeenCalledWith("t1", { type: "tod_reply", outcome: "skipped" });
  });

  it("offers done and skip for a dare, with no box to write in", () => {
    show(run({ turns: [turn({ choice: "dare" })] }));
    expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(answer).toHaveBeenCalledWith("t1", { type: "tod_reply", outcome: "done" });
  });

  it("announces the other person's answer", () => {
    show(
      run({
        turn: "me",
        turnNumber: 2,
        turns: [turn({ number: 1, by: "them", outcome: "answered", text: "The canteen." })],
      }),
    );
    expect(screen.getByText("Kavya answered: The canteen.")).toBeInTheDocument();
  });

  it("shows the other person's last turn on the viewer's own turn", () => {
    show(
      run({
        turn: "me",
        turnNumber: 2,
        turns: [turn({ number: 1, by: "them", outcome: "answered", text: "The canteen." })],
      }),
    );
    // On the page itself, not only in the read-aloud region.
    expect(screen.getAllByText("The canteen.").some((node) => !node.closest("[aria-live]"))).toBe(true);
    expect(screen.getAllByText(CARD).length).toBeGreaterThan(0);
  });

  it("says a dare was done, or a card skipped, without counting", () => {
    show(run({ turn: "me", turnNumber: 2, turns: [turn({ number: 1, by: "them", choice: "dare", outcome: "done" })] }));
    expect(screen.getAllByText("Kavya did the dare.").some((node) => !node.closest("[aria-live]"))).toBe(true);
  });

  it("waits while it's their turn, naming the kind of card only", () => {
    show(run({ turn: "them", turnNumber: 2, turns: [turn({ outcome: "skipped" }), turn({ number: 2, by: "them", choice: "dare" })] }));
    expect(screen.getByText("Kavya is on a dare…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Done" })).not.toBeInTheDocument();
  });

  it("finishes with six turns, all in", () => {
    show(run({ status: "completed", turn: null, turnNumber: 6, completedAt: 2 }));
    expect(screen.getByText("Six turns, all in.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rematch" })).toBeInTheDocument();
  });

  it("says why an answer didn't go, in the middle of the page", () => {
    handle.error = "After dark is off in this Duo.";
    show(run({}));
    expect(screen.getByRole("alert")).toHaveTextContent("After dark is off in this Duo.");
  });
});
