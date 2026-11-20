import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, NeverHaveIEverRun, ProfileId, WhoMoreLikelyRun } from "@/types";
import { LikelyGame } from "./LikelyGame";
import { NeverGame } from "./NeverGame";
import type { ActivityScreenProps } from "./types";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const answer = vi.fn();
const end = vi.fn();
const restart = vi.fn();
const handle: {
  run: WhoMoreLikelyRun | NeverHaveIEverRun | undefined;
  error: string | null;
  limit: null;
  busy: boolean;
} = { run: undefined, error: null, limit: null, busy: false };
vi.mock("./useRun", () => ({ useRun: () => ({ ...handle, answer, end, restart }) }));

const base = {
  id: "run-1",
  status: "inProgress" as const,
  startedBy: "me" as const,
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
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
  answer.mockResolvedValue({});
  end.mockResolvedValue({});
  handle.run = undefined;
  handle.error = null;
  handle.busy = false;
});

describe("the sealed rounds loop", () => {
  it("keeps Lock in off until you pick, then seals the pick", async () => {
    handle.run = likelyRun();
    render(<LikelyGame {...props()} />);
    const lock = screen.getByRole("button", { name: "Lock in" });
    expect(lock).toBeDisabled();
    expect(screen.getByRole("heading", { name: "Who's more likely to mark a proxy for the other?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Kavya/ }));
    expect(lock).toBeEnabled();
    expect(pens(screen.getByRole("radio", { name: /Kavya/ }))).toEqual(["hsl(var(--primary))"]);
    fireEvent.click(lock);
    expect(answer).toHaveBeenCalledWith("wml-proxy-attendance", { type: "point", at: "them" });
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
    await screen.findByText("You said you, Kavya said Kavya.");
    const you = screen.getByRole("radio", { name: /You/ });
    const kavya = screen.getByRole("radio", { name: /Kavya/ });
    expect(pens(you)).toEqual(["hsl(var(--primary))"]);
    expect(pens(kavya)).toEqual(["hsl(var(--ink))"]);
  });

  it("circles both pens on one option when you agree", async () => {
    handle.run = likelyRun({ sealed: [{ questionId: "wml-proxy-attendance", mine: "them" }] });
    const { rerender } = render(<LikelyGame {...props()} />);
    handle.run = likelyRun({
      rounds: [{ questionId: "wml-proxy-attendance", mine: "them", theirs: "them" }],
    });
    rerender(<LikelyGame {...props()} />);
    await screen.findByText("You both said Kavya.");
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
    expect(screen.getByText("Who's more likely to mark a proxy for the other?")).toBeInTheDocument();
    expect(screen.getByText("You both said you.")).toBeInTheDocument();
    expect(screen.getByText("Who's more likely to finish a whole Maggi at 2 AM?")).toBeInTheDocument();
    expect(screen.getByText("You said you, Kavya said Kavya.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Talk about it" }));
    expect(onTalk).toHaveBeenCalledOnce();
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
    expect(screen.getByText("Kavya has.")).toBeInTheDocument();
    expect(screen.getByText("Which film was worth bunking a lab for?")).toBeInTheDocument();
    const never = screen.getByRole("radio", { name: "Never" });
    const have = screen.getByRole("radio", { name: "I have" });
    expect(pens(never)).toEqual(["hsl(var(--primary))"]);
    expect(pens(have)).toEqual(["hsl(var(--ink))"]);
  });

  it("has no starter when neither has", async () => {
    await revealed(false, false);
    expect(screen.getByText("Neither of you has.")).toBeInTheDocument();
    expect(screen.queryByText("Which film was worth bunking a lab for?")).not.toBeInTheDocument();
    expect(within(screen.getByRole("radiogroup")).getAllByRole("radio")).toHaveLength(2);
  });
});
