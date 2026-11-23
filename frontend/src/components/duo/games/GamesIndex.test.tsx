import { fireEvent, render, screen, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITIES } from "@/config/activities";
import { GAME_GROUPS } from "@/config/games";
import { gameCatalogue } from "@/lib/games/catalogue";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import { afterLayout, layOut } from "@/test/layout";
import type {
  ActivityKind,
  DiscoveryProfile,
  Duo,
  DuoPresence,
  ProfileId,
  StonePaperScissorsRun,
} from "@/types";
import { markFinishSeen } from "@/components/duo/activities/finishSeen";
import { ChitBowl } from "./ChitBowl";
import { GamesIndex } from "./GamesIndex";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const NOW = Date.parse("2026-11-20T18:00:00Z");

const kavya = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Kavya",
  interests: [],
  vibes: [],
  campusRhythm: [],
  firstHangout: [],
} as unknown as DiscoveryProfile;

const partner = { role: "them" as const, name: "Kavya", photo: undefined };

const presenceOf = (state: DuoPresence["state"], activity: ActivityKind | null = null): DuoPresence => ({
  state,
  room: state === "in_activity" ? "games" : null,
  activity,
});

function sps(over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun {
  return {
    id: "sps-1",
    kind: "stone_paper_scissors",
    status: "inProgress",
    startedBy: "them",
    startedAt: NOW - 60_000,
    updatedAt: NOW - 30_000,
    completedAt: null,
    ended: false,
    version: 2,
    moment: null,
    rounds: [],
    score: { mine: 0, theirs: 0 },
    sealed: null,
    partnerThrew: false,
    winner: null,
    ...over,
  };
}

const fresh = (over: Partial<Duo> = {}): Duo => ({ ...newDuo("duo-1", kavya.id, NOW - 86_400_000), ...over });

function open(duo: Duo, presence: DuoPresence = UNKNOWN_PRESENCE) {
  const onOpen = vi.fn();
  const onBack = vi.fn();
  render(
    <GamesIndex
      duo={duo}
      partner={partner}
      presence={presence}
      viewer={null}
      profile={kavya}
      now={NOW}
      onBack={onBack}
      onOpen={onOpen}
    />,
  );
  return { onOpen, onBack };
}

const row = (title: string) => screen.getByRole("button", { name: title });

describe("a row at Android's 200% text", () => {
  it("puts whose move it is under the name, though a rem container query would still read the row as wide", async () => {
    layOut(371, 32);
    open(fresh());
    await afterLayout();
    const li = row("Book Cricket").closest("li");
    expect(li).toHaveAttribute("data-narrow");
    expect(row("Book Cricket").className).toContain("group-data-[narrow]/row:grid-cols-[58px_minmax(0,1fr)]");
    document.documentElement.style.fontSize = "";
  });
});

beforeEach(() => {
  motion.reduce = false;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the Games screen", () => {
  it("is titled Games, with a way back to the Duo", () => {
    const { onBack } = open(fresh());
    expect(screen.getByRole("heading", { level: 1, name: "Games" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to your Duo" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("lists the groups in GAME_GROUPS order, each game in the catalogue's order", () => {
    const duo = fresh();
    const presence = presenceOf("online");
    open(duo, presence);
    const expected = gameCatalogue(duo, presence);
    const titles = GAME_GROUPS.map((group) => group.title);
    const shown = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent ?? "")
      .filter((text) => titles.includes(text));
    expect(shown).toEqual(expected.map((entry) => entry.group.title));
    for (const { group, kinds } of expected) {
      const list = screen.getByRole("list", { name: group.title });
      const names = within(list)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label"));
      expect(names).toEqual(kinds.map((kind) => ACTIVITIES[kind].title));
    }
  });

  it("says how many games each group has", () => {
    open(fresh());
    const know = screen.getByRole("list", { name: "Get to know each other" });
    expect(within(know).getAllByRole("listitem")).toHaveLength(7);
    // The count reads "7"; a screen reader hears "7 games". Its own group's, whatever another counts.
    const section = screen.getByRole("region", { name: "Get to know each other" });
    expect(within(section).getByText("7")).toHaveTextContent("7 games");
  });

  it("names a game never played as new, with what it is", () => {
    open(fresh());
    const tot = row("This or That");
    expect(tot).toHaveTextContent(ACTIVITIES.this_or_that.tagline);
    expect(tot).toHaveTextContent("New");
  });

  it("a row says how often you've played and how it went last time", () => {
    open(
      fresh({
        games: {
          book_cricket: {
            played: 2,
            last: { winner: "them", summary: null, score: { mine: 22, theirs: 23 }, at: NOW - 86_400_000 },
          },
          this_or_that: { played: 1, last: null },
        },
      }),
    );
    expect(row("Book Cricket")).toHaveTextContent("Played 2 times · Last time: Kavya won, 23 to 22");
    expect(row("This or That")).toHaveTextContent("Played once");
    expect(row("This or That")).not.toHaveTextContent("New");
  });

  it("says it's your turn, in your pen, once the other person has moved", () => {
    const { onOpen } = open(fresh({ runs: [sps({ partnerThrew: true })] }));
    const status = within(row("Stone Paper Scissors")).getByText("Your turn");
    expect(status).toHaveClass("text-primary-ink");

    // …and leads the screen with it, one tap from playing.
    const turns = screen.getByRole("list", { name: "Your turns" });
    expect(within(turns).getByText("Stone Paper Scissors · your move")).toBeInTheDocument();
    const play = within(turns).getByRole("button", { name: "Play" });
    // A short word with the row's room to spare: 44px each way.
    expect(play).toHaveClass("min-h-11", "min-w-11");
    fireEvent.click(play);
    expect(onOpen).toHaveBeenCalledWith("stone_paper_scissors", false);
  });

  it("keeps its lists lists for VoiceOver, which drops an unstyled list's role", () => {
    open(fresh({ runs: [sps({ partnerThrew: true })] }));
    const lists = [...document.body.querySelectorAll("ul, ol")].filter((list) => !list.closest('[aria-hidden="true"]'));
    expect(lists.length).toBeGreaterThan(1);
    for (const list of lists) expect(list).toHaveAttribute("role", "list");
  });

  it("keeps their turn quiet: it isn't yours", () => {
    open(fresh({ runs: [sps({ status: "waitingForPartner", sealed: "stone" })] }));
    const status = within(row("Stone Paper Scissors")).getByText("Kavya's turn");
    expect(status).not.toHaveClass("text-primary-ink");
    expect(screen.queryByRole("list", { name: "Your turns" })).not.toBeInTheDocument();
  });

  it("marks the game they're in as live", () => {
    open(fresh(), presenceOf("in_activity", "book_cricket"));
    const status = within(row("Book Cricket")).getByText("Live");
    expect(status).toHaveClass("text-success");
    expect(row("Book Cricket")).toHaveTextContent("Kavya's in it now");
  });

  it("opens a game from its row, lifting its drawing onto the cover", () => {
    const { onOpen } = open(fresh());
    fireEvent.click(row("Book Cricket"));
    expect(onOpen).toHaveBeenCalledWith("book_cricket", true);
  });

  it("doesn't lift into a game already under way: there's no cover to land on", () => {
    const { onOpen } = open(fresh({ runs: [sps()] }));
    fireEvent.click(row("Stone Paper Scissors"));
    expect(onOpen).toHaveBeenCalledWith("stone_paper_scissors", false);
  });

  it("doesn't lift with reduced motion", () => {
    motion.reduce = true;
    const { onOpen } = open(fresh());
    fireEvent.click(row("Book Cricket"));
    expect(onOpen).toHaveBeenCalledWith("book_cricket", false);
  });

  describe("a game whose finish you haven't seen (Ruling 31)", () => {
    const finished = (id: string) => sps({ id, status: "completed", winner: "me", score: { mine: 3, theirs: 0 } });

    it("opens on that finish without a lift: there's no cover to land on", () => {
      const { onOpen } = open(fresh({ runs: [finished("sps-missed")] }));
      fireEvent.click(row("Stone Paper Scissors"));
      expect(onOpen).toHaveBeenCalledWith("stone_paper_scissors", false);
    });

    it("lifts again once that finish has been on screen, opening on the cover", () => {
      markFinishSeen("sps-seen");
      const { onOpen } = open(fresh({ runs: [finished("sps-seen")] }));
      fireEvent.click(row("Stone Paper Scissors"));
      expect(onOpen).toHaveBeenCalledWith("stone_paper_scissors", true);
    });
  });

  it("leads with whether they're here", () => {
    open(fresh(), presenceOf("online"));
    expect(screen.getByText("Kavya's here now.")).toBeInTheDocument();
    expect(screen.getByText(/Start anything and Kavya can join live\./)).toBeInTheDocument();
  });

  it("says plainly when they aren't", () => {
    open(fresh(), presenceOf("offline"));
    expect(screen.getByText("Kavya isn't here right now.")).toBeInTheDocument();
  });

  it("offers tonight's page, and plays it", () => {
    const { onOpen } = open(fresh());
    // A new Duo starts with This or That.
    const page = screen.getByRole("region", { name: "Tonight's game" });
    expect(within(page).getByRole("heading", { name: "This or That" })).toBeInTheDocument();
    fireEvent.click(within(page).getByRole("button", { name: "Play This or That" }));
    expect(onOpen).toHaveBeenCalledWith("this_or_that", true);
  });

  it("while the Duo's games arrive, says so instead of guessing", () => {
    render(
      <GamesIndex
        duo={fresh()}
        partner={partner}
        presence={UNKNOWN_PRESENCE}
        viewer={null}
        profile={kavya}
        now={NOW}
        loading
        onBack={vi.fn()}
        onOpen={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Opening the games…");
    expect(screen.queryByRole("button", { name: "This or That" })).not.toBeInTheDocument();
  });

  it("ends with the chit bowl, and a chit's Play opens its game", () => {
    // The last chit in the bowl (tonight's page already offers the first).
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { onOpen } = open(fresh());
    fireEvent.click(screen.getByRole("button", { name: "Pick a chit at random" }));
    const last = gameCatalogue(fresh(), UNKNOWN_PRESENCE).flatMap((group) => group.kinds).at(-1) ?? "book_cricket";
    expect(last).not.toBe("this_or_that");
    fireEvent.click(screen.getByRole("button", { name: `Play ${ACTIVITIES[last].title}` }));
    expect(onOpen).toHaveBeenCalledWith(last, false);
  });
});

describe("the chit bowl", () => {
  const kinds: ActivityKind[] = ["book_cricket", "this_or_that", "two_truths"];

  it("draws a chit naming a game from the bowl, and Play picks it", () => {
    const onPick = vi.fn();
    render(<ChitBowl kinds={kinds} onPick={onPick} />);
    expect(screen.queryByRole("button", { name: /^Play / })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pick a chit at random" }));
    const play = screen.getByRole("button", { name: /^Play / });
    fireEvent.click(play);
    expect(onPick).toHaveBeenCalledOnce();
    const picked = onPick.mock.calls[0]?.[0] as ActivityKind;
    expect(kinds).toContain(picked);
    expect(screen.getByText(ACTIVITIES[picked].title)).toBeInTheDocument();
  });

  it("Another draws a different game", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const onPick = vi.fn();
    render(<ChitBowl kinds={kinds} onPick={onPick} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick a chit at random" }));
    expect(screen.getByText("This or That")).toBeInTheDocument();
    // The same draw again would land on the same chit; Another never does.
    random.mockReturnValue(0.5);
    fireEvent.click(screen.getByRole("button", { name: "Another" }));
    expect(screen.queryByText("This or That")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Play / }));
    const picked = onPick.mock.calls[0]?.[0] as ActivityKind;
    expect(picked).not.toBe("this_or_that");
    expect(kinds).toContain(picked);
  });

  it("keeps focus on Another as it draws a new chit, for a keyboard or switch", () => {
    render(<ChitBowl kinds={kinds} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick a chit at random" }));
    const first = screen.getByRole("button", { name: "Another" });
    first.focus();
    fireEvent.click(first);
    const next = screen.getByRole("button", { name: "Another" });
    // A new chit, with a new Another on it: the old one went with its chit.
    expect(first).not.toBeInTheDocument();
    expect(next).toHaveFocus();
  });

  it("offers no Another when there's only one game in the bowl", () => {
    render(<ChitBowl kinds={["book_cricket"]} onPick={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Pick a chit at random" }));
    expect(screen.getByText("Book Cricket")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Another" })).not.toBeInTheDocument();
  });
});
