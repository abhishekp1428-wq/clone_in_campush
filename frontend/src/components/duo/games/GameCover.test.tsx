import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITIES } from "@/config/activities";
import { APP_BACK_EVENT } from "@/hooks/useAppBack";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { ActivityKind, Duo, DuoInvitation, DuoPresence, ProfileId } from "@/types";
import { GameCover } from "./GameCover";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

// The lift itself is the motion tests' business: here, only that the cover goes home and can come back.
const lift = vi.hoisted(() => ({
  reverse: vi.fn(async () => undefined),
  rest: vi.fn(),
  flying: false,
}));
vi.mock("@/components/motion/LiftFrom", () => ({
  useLift: () => ({
    capture: vi.fn(),
    ref: () => undefined,
    style: {},
    reverse: lift.reverse,
    rest: lift.rest,
    flying: () => lift.flying,
  }),
}));

const NOW = Date.parse("2026-11-20T18:00:00Z");
const partner = { role: "them" as const, name: "Kavya", photo: undefined };

const presenceOf = (state: DuoPresence["state"], activity: ActivityKind | null = null): DuoPresence => ({
  state,
  room: state === "in_activity" ? "games" : null,
  activity,
});

const fresh = (over: Partial<Duo> = {}): Duo => ({
  ...newDuo("duo-1", "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId, NOW - 86_400_000),
  ...over,
});

function cover(kind: ActivityKind, presence: DuoPresence = UNKNOWN_PRESENCE, duo: Duo = fresh()) {
  const onPlay = vi.fn();
  const onInvite = vi.fn();
  const onClose = vi.fn();
  render(
    <GameCover
      kind={kind}
      duo={duo}
      partner={partner}
      presence={presence}
      now={NOW}
      onPlay={onPlay}
      onInvite={onInvite}
      onClose={onClose}
    />,
  );
  return { onPlay, onInvite, onClose };
}

beforeEach(() => {
  motion.reduce = false;
});

describe("a game's cover", () => {
  it("names the game and says what it is", () => {
    cover("book_cricket");
    // Its name grows with large text, to a point where one word still fits a 320px phone.
    expect(screen.getByRole("heading", { level: 1, name: "Book Cricket" })).toHaveClass("text-[min(2.55rem,52px)]");
    expect(screen.getByText("Cricket at the back of a notebook.")).toBeInTheDocument();
  });

  it("numbers its rules, from the config, in the other person's name", () => {
    cover("book_cricket");
    const rules = screen.getByRole("list", { name: "How to play" });
    const lines = within(rules).getAllByRole("listitem").map((item) => item.textContent);
    expect(lines).toHaveLength(ACTIVITIES.book_cricket.rules.length);
    expect(lines).toEqual(
      ACTIVITIES.book_cricket.rules.map((rule) => rule.replaceAll("**", "").replaceAll("{name}", "Kavya")),
    );
    expect(lines.join(" ")).toContain("Kavya bats second");
    // The words that matter stand out.
    expect(within(rules).getByText("left page").tagName).toBe("B");
  });

  it("says how long it takes and how it's played", () => {
    cover("book_cricket");
    expect(screen.getByText("About 3 min · live or later")).toBeInTheDocument();
  });

  it("says how often you've played it and how it went", () => {
    cover(
      "book_cricket",
      UNKNOWN_PRESENCE,
      fresh({
        games: {
          book_cricket: {
            played: 1,
            last: { winner: "me", summary: null, score: { mine: 31, theirs: 12 }, at: NOW - 86_400_000 },
          },
        },
      }),
    );
    expect(screen.getByText("Played once · Last time: you won, 31 to 12")).toBeInTheDocument();
  });

  it("shows Start and Invite Kavya when Kavya isn't here", () => {
    const { onPlay, onInvite } = cover("book_cricket", presenceOf("offline"));
    expect(screen.getByText("Kavya isn't here right now.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play with Kavya" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Invite Kavya" }));
    expect(onInvite).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it("never promises turn by turn for a live-only game: you both need to be here, so Invite comes first", () => {
    for (const presence of [
      presenceOf("offline"),
      presenceOf("away"),
      { state: "in_activity", room: "movie", activity: null } satisfies DuoPresence,
    ]) {
      const view = render(
        <GameCover
          kind="swim_team"
          duo={fresh({ afterDark: { mine: true, theirs: true } })}
          partner={partner}
          presence={presence}
          now={NOW}
          onPlay={vi.fn()}
          onInvite={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      expect(screen.getByText("You both need to be here. Invite them over.")).toBeInTheDocument();
      expect(screen.queryByText(/play (theirs|their turn)/)).not.toBeInTheDocument();
      const buttons = within(view.container).getAllByRole("button").map((b) => b.textContent);
      expect(buttons.indexOf("Invite Kavya")).toBeGreaterThan(-1);
      expect(buttons.indexOf("Invite Kavya")).toBeLessThan(buttons.indexOf("Start"));
      view.unmount();
    }
  });

  it("plays with Kavya when she's here", () => {
    const { onPlay } = cover("book_cricket", presenceOf("online"));
    expect(screen.getByText("Kavya's here now.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite Kavya" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Play with Kavya" }));
    expect(onPlay).toHaveBeenCalledOnce();
  });

  it("plays with Kavya when she's already on this game", () => {
    cover("book_cricket", presenceOf("in_activity", "book_cricket"));
    expect(screen.getByRole("button", { name: "Play with Kavya" })).toBeInTheDocument();
  });

  it("plays with Kavya when she's on the Games screen, picking", () => {
    cover("book_cricket", { state: "in_activity", room: "games", activity: null });
    expect(screen.getByText("Kavya's picking a game.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play with Kavya" })).toBeInTheDocument();
  });

  it("offers Start and Invite when Kavya is in another room, where she won't see you start", () => {
    const { onInvite } = cover("book_cricket", { state: "in_activity", room: "movie", activity: null });
    expect(screen.getByText("Kavya's in the Movie Room.")).toBeInTheDocument();
    expect(screen.getByText("Invite them over, or start and they'll play theirs later.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play with Kavya" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Invite Kavya" }));
    expect(onInvite).toHaveBeenCalledOnce();
  });

  it("says when Kavya is in another game, and still lets you start or invite", () => {
    cover("book_cricket", presenceOf("in_activity", "stone_paper_scissors"));
    expect(screen.getByText("Kavya is in another game.")).toBeInTheDocument();
    expect(screen.getByText("Try again in a bit.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invite Kavya" })).toBeInTheDocument();
  });

  it("says the invitation is out once it's sent", () => {
    const sent: DuoInvitation = {
      id: "inv-1",
      from: "me",
      room: "games",
      activity: "book_cricket",
      createdAt: NOW - 60_000,
      status: "sent",
      respondedAt: null,
      expiresAt: NOW + 3_600_000,
    };
    cover("book_cricket", presenceOf("offline"), fresh({ invitations: [sent] }));
    expect(screen.queryByRole("button", { name: "Invite Kavya" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invited" })).toBeDisabled();
  });

  describe("your invitation to this game", () => {
    const mine = (over: Partial<DuoInvitation>): DuoInvitation => ({
      id: "inv-cricket",
      from: "me",
      room: "games",
      activity: "book_cricket",
      createdAt: NOW - 120_000,
      status: "pending",
      respondedAt: null,
      expiresAt: NOW + 3_600_000,
      ...over,
    });

    it("still counts after you've invited them to the Music Room since", () => {
      // Newest first, as the server sends them: the Music invite is the latest you sent.
      const music = mine({ id: "inv-music", room: "music", activity: null, createdAt: NOW - 30_000, status: "sent" });
      cover("book_cricket", presenceOf("offline"), fresh({ invitations: [music, mine({})] }));
      expect(screen.getByRole("button", { name: "Invited" })).toBeDisabled();
    });

    it("lets you invite again once it has run out", () => {
      cover("book_cricket", presenceOf("offline"), fresh({ invitations: [mine({ expiresAt: NOW - 1 })] }));
      expect(screen.getByRole("button", { name: "Invite Kavya" })).toBeEnabled();
    });

    it("isn't one to another game", () => {
      cover("book_cricket", presenceOf("offline"), fresh({ invitations: [mine({ activity: "stone_paper_scissors" })] }));
      expect(screen.getByRole("button", { name: "Invite Kavya" })).toBeEnabled();
    });
  });

  it("goes back from its ×", () => {
    const { onClose } = cover("book_cricket");
    fireEvent.click(screen.getByRole("button", { name: "Back to your Duo" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("going back from a cover that lifted in", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // The drawing is flying as the cover mounts: it lifted in from a row.
    lift.flying = true;
  });

  afterEach(() => {
    vi.useRealTimers();
    lift.flying = false;
  });

  it("sends the drawing home, then goes back", async () => {
    const { onClose } = cover("book_cricket");
    fireEvent.click(screen.getByRole("button", { name: "Back to your Duo" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(lift.reverse).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("comes back, and its × works again, when back went nowhere", async () => {
    const { onClose } = cover("book_cricket");
    const x = screen.getByRole("button", { name: "Back to your Duo" });
    fireEvent.click(x);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(onClose).toHaveBeenCalledOnce();
    // A second tap while it's still on its way home does nothing more.
    fireEvent.click(x);
    expect(lift.reverse).toHaveBeenCalledOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(lift.rest).toHaveBeenCalledOnce();
    fireEvent.click(x);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

/** Android's Back, as the app offers it to the page; true when the page took it. */
function androidBack(): boolean {
  return !window.dispatchEvent(new Event(APP_BACK_EVENT, { cancelable: true }));
}

describe("Android's Back on a cover", () => {
  afterEach(() => {
    vi.useRealTimers();
    lift.flying = false;
  });

  it("goes the way the × does when the drawing lifted in: words out, drawing home, then back", async () => {
    vi.useFakeTimers();
    lift.flying = true;
    const { onClose } = cover("book_cricket");
    expect(androidBack()).toBe(true);
    // A second Back while it's on its way home waits for the first.
    expect(androidBack()).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(lift.reverse).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("is ordinary history Back for a cover that just appeared", () => {
    const { onClose } = cover("book_cricket");
    expect(androidBack()).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("is ordinary history Back under reduced motion, which has no lift to reverse", () => {
    motion.reduce = true;
    lift.flying = true;
    const { onClose } = cover("book_cricket");
    expect(androidBack()).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lets go of Back once the cover is gone", () => {
    lift.flying = true;
    cover("book_cricket");
    cleanup();
    expect(androidBack()).toBe(false);
  });
});

describe("the cover's dock at large text", () => {
  const dockOf = () => screen.getByRole("button", { name: "Start" }).closest("div.duo-atmosphere") as HTMLElement;
  const heightOf = (dock: number) =>
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("duo-atmosphere") ? dock : 0;
    });
  afterEach(() => vi.restoreAllMocks());

  it("stays in thumb reach while it's small", () => {
    heightOf(150); // of 768 (jsdom's window): 20%
    cover("book_cricket", presenceOf("offline"));
    expect(dockOf()).toHaveClass("sticky", "bottom-0");
  });

  it("sits at the end of the page once it's taller than 30% of the screen, never over the rules", () => {
    heightOf(376); // 200% text: the live check measured 376px, 45% of an 844px phone
    cover("book_cricket", presenceOf("offline"));
    expect(dockOf()).not.toHaveClass("sticky");
  });
});
