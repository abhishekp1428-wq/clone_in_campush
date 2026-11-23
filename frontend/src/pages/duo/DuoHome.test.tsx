import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as FramerMotion from "framer-motion";
import { duoActivityPath, duoRoomPath } from "@/app/routes";
import type { DuoContext } from "@/components/duo/duoContext";
import { GAME_TILT } from "@/components/duo/games/tilt";
import { ACTIVITIES } from "@/config/activities";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { ApiError } from "@/services/api";
import { describeSignal, type SharedSignal } from "@/lib/sharedContext";
import { newDuo } from "@/state/duo/model";
import { afterLayout, layOut } from "@/test/layout";
import type {
  ActivityKind,
  DiscoveryProfile,
  Duo,
  DuoInvitation,
  DuoPresence,
  ProfileId,
  SharedMoment,
  SongSwapRun,
  StonePaperScissorsRun,
  WhoMoreLikelyRun,
} from "@/types";
import DuoHome from "./DuoHome";

const NOW = Date.parse("2026-11-20T18:00:00Z");

const app = {
  flags: { firstDuoWelcomeSeen: true },
  setFlag: vi.fn(),
  clock: NOW,
  markMomentsSeen: vi.fn(),
  isPartnerTyping: () => false,
  respondToInvitation: vi.fn(async () => undefined),
  seeInvitation: vi.fn(),
  sendInvitation: vi.fn(async () => undefined),
  setDuoMuted: vi.fn(async () => undefined),
  blockProfile: vi.fn(async () => undefined),
  unmatch: vi.fn(),
};

vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const toast = vi.fn();
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));

const motion = { reduce: false };
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

// The Lift itself has its own tests: here, only what it's handed.
const lift = { capture: vi.fn() };
vi.mock("@/components/motion/LiftFrom", () => ({
  useLift: () => ({ capture: lift.capture, ref: () => undefined, style: {}, reverse: async () => undefined, rest: vi.fn() }),
}));

const openRoom = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  app.respondToInvitation.mockImplementation(async () => undefined);
  motion.reduce = false;
});

const kavya: DiscoveryProfile = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Kavya",
  username: "kavya",
  age: 20,
  college: "MITS Gwalior",
  city: "Gwalior",
  campusLocation: "",
  bio: "",
  prompts: [],
  photos: ["https://media.test/kavya.jpg"],
  interests: [],
  vibes: [],
  campusRhythm: [],
  intention: "slow_burn" as DiscoveryProfile["intention"],
  customIntention: "",
  firstHangout: [],
  verified: true,
};

const signal = (kind: SharedSignal["kind"], values: string[]): SharedSignal => {
  const found = describeSignal(kind, values);
  if (!found) throw new Error(`no words for ${kind}`);
  return found;
};

function context(
  duo: Duo,
  signals: readonly SharedSignal[],
  contentLoading: boolean,
  presence: DuoPresence,
): DuoContext {
  return {
    duo,
    profile: kavya,
    signals,
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: kavya.photos[0] },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence,
    playback: {} as DuoContext["playback"],
    contentLoading,
    openRoom,
  };
}

/** The chat, as far as these tests need it: somewhere to go, and Back. */
function ChatStub() {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(-1)}>
      Back from the chat
    </button>
  );
}

/** The home's own history entry, as it stands. */
function HomeEntry() {
  return <p data-testid="home-entry">{JSON.stringify(useLocation().state)}</p>;
}

/** Anywhere else in the Duo: where it went. */
function Elsewhere() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p>{`At ${location.pathname}`}</p>
      <p data-testid="arrived-with">{JSON.stringify(location.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Back from there
      </button>
    </>
  );
}

interface Opening {
  signals?: readonly SharedSignal[];
  /** The history entry's state, as Discover or Matches leave it. */
  state?: unknown;
  contentLoading?: boolean;
  presence?: DuoPresence;
}

function open(
  duo: Duo,
  { signals = [], state = null, contentLoading = false, presence = UNKNOWN_PRESENCE }: Opening = {},
) {
  return render(
    <MemoryRouter initialEntries={["/matches", { pathname: `/duo/${duo.id}`, state }]} initialIndex={1}>
      <Routes>
        <Route path="/matches" element={<p>The Matches tab</p>} />
        <Route element={<Outlet context={context(duo, signals, contentLoading, presence)} />}>
          <Route
            path="/duo/:duoId"
            element={
              <>
                <DuoHome />
                <HomeEntry />
              </>
            }
          />
          <Route path="/duo/:duoId/chat" element={<ChatStub />} />
          <Route path="/duo/:duoId/*" element={<Elsewhere />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const staple = (container: HTMLElement) => container.querySelector('svg[viewBox="0 0 34 12"]');

const fresh = (): Duo => newDuo("duo-1", kavya.id, NOW - 60 * 60_000);

const invitation: DuoInvitation = {
  id: "inv-1",
  from: "them",
  room: "games",
  activity: "book_cricket",
  createdAt: NOW - 4 * 60_000,
  status: "pending",
  respondedAt: null,
  expiresAt: NOW + 60 * 60_000,
};

describe("the Duo home", () => {
  it("leads with the partner's name as the page heading", () => {
    open(fresh());
    expect(screen.getByRole("heading", { level: 1, name: "Kavya" })).toBeInTheDocument();
    expect(screen.getByText("and you, matched today")).toBeInTheDocument();
  });

  it("has no Your move when nothing is waiting", () => {
    open(fresh());
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
  });

  it("puts an invitation in Your move, with Join and Not now", () => {
    open({ ...fresh(), invitations: [invitation] });
    const move = screen.getByRole("group", { name: "Your move" });
    expect(within(move).getByText("Kavya invited you to Book Cricket.")).toBeInTheDocument();
    expect(within(move).getByRole("button", { name: "Join Kavya" })).toBeInTheDocument();
    expect(within(move).getByRole("button", { name: "Not now" })).toBeInTheDocument();
  });

  it("puts a song swap you've both picked in Your move, and Reveal opens it", () => {
    // Matches badges this as "Kavya answered"; the home says what's waiting.
    const swap: SongSwapRun = {
      id: "swap-1",
      kind: "song_swap",
      status: "readyToReveal",
      startedBy: "them",
      startedAt: NOW - 60 * 60_000,
      updatedAt: NOW - 5 * 60_000,
      completedAt: null,
      ended: false,
      version: 3,
      moment: null,
      mine: "track-1",
      theirs: null,
      partnerAnswered: true,
    };
    open({ ...fresh(), runs: [swap] });
    const move = screen.getByRole("group", { name: "Your move" });
    expect(within(move).getByText("Kavya picked a song for you too")).toBeInTheDocument();
    expect(within(move).getByText("Reveal both songs together")).toBeInTheDocument();
    fireEvent.click(within(move).getByRole("button", { name: "Reveal" }));
    expect(openRoom).toHaveBeenCalledWith("music", expect.any(HTMLElement), duoActivityPath("duo-1", "song_swap"));
  });

  it("says plainly that nothing has been kept yet", () => {
    open(fresh());
    expect(screen.getByText("Nothing kept yet. Finish a game and it lands here.")).toBeInTheDocument();
  });

  it("says plainly that nothing has been said yet", () => {
    open(fresh());
    expect(screen.getByText("Nothing said yet.")).toBeInTheDocument();
    expect(screen.getByText('Start with something better than "hey".')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Write to Kavya…" })).toBeInTheDocument();
  });

  it("keeps Plan a hangout closed, and says why, until you've done something together", () => {
    open(fresh());
    expect(screen.getByText("Plan a hangout")).toBeInTheDocument();
    expect(screen.getByText("Opens once you've done something together")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Plan a hangout/ })).not.toBeInTheDocument();
  });

  it("opens Music and Movie from day one", () => {
    open(fresh());
    expect(screen.getByRole("button", { name: /^Music/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Movie/ })).toBeInTheDocument();
  });

  it("opens Plan a hangout once you have", () => {
    open({ ...fresh(), roomVisits: { hangout: NOW - 1000 } });
    expect(screen.queryByText("Opens once you've done something together")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Plan a hangout/ })).toBeInTheDocument();
  });

  it("names a shared thing once, however the two lists spell it", () => {
    open(fresh(), {
      signals: [
        signal("hangout", ["Coffee & conversation"]),
        signal("rhythm", ["Café & conversations"]),
        signal("interests", ["Entrepreneurship"]),
      ],
    });
    const shared = screen.getByText(/You both picked/);
    expect(shared).toHaveTextContent("You both picked coffee & conversation and entrepreneurship.");
    expect(within(shared).getAllByText(/conversation/i)).toHaveLength(1);
  });

  it("offers tonight's question when none is open", () => {
    open(fresh());
    expect(screen.getByText("One real question, answered by both of you")).toBeInTheDocument();
    // A sentence, so it wraps like one at large text rather than running off the screen.
    expect(screen.getByRole("button", { name: "Answer tonight's question" })).toHaveClass("whitespace-normal");
  });

  it("ends by saying who can see it", () => {
    open(fresh());
    expect(screen.getByText("Only you two can see this Duo")).toBeInTheDocument();
  });

  it("keeps the latest three moments out as stubs, and counts them all", () => {
    const moment = (i: number): SharedMoment => ({
      id: `m${i}`,
      room: "games",
      type: "this_or_that",
      title: `You both picked option ${i}.`,
      detail: "",
      createdAt: NOW - (10 - i) * 60_000,
      runId: `r${i}`,
    });
    open({ ...fresh(), moments: [1, 2, 3, 4].map(moment) });
    // A short word, given its 44px.
    expect(screen.getByRole("button", { name: "All 4" })).toHaveClass("min-w-11");
    expect(screen.getAllByRole("button", { name: /^This or That/ })).toHaveLength(3);
    expect(screen.getByText(/You both picked option 4 ·/)).toBeInTheDocument();
    expect(screen.queryByText(/You both picked option 1 ·/)).not.toBeInTheDocument();
  });

  it("keeps its lists lists for VoiceOver, which drops an unstyled list's role", () => {
    const moment: SharedMoment = {
      id: "m1",
      room: "games",
      type: "this_or_that",
      title: "You both picked tea.",
      detail: "",
      createdAt: NOW - 60_000,
      runId: "r1",
    };
    const sent: DuoInvitation = { ...invitation, from: "me", room: "music", activity: null, status: "sent" };
    const { container } = open({ ...fresh(), moments: [moment], invitations: [sent] });
    const lists = [...container.querySelectorAll("ul, ol")].filter((list) => !list.closest('[aria-hidden="true"]'));
    // Kept, More games and the line about your invitation.
    expect(lists.length).toBeGreaterThanOrEqual(3);
    for (const list of lists) expect(list).toHaveAttribute("role", "list");
  });

  it("shows how your own invitation is going, and offers a way in once they join", () => {
    const mine: DuoInvitation = { ...invitation, from: "me", room: "music", activity: null };
    open({ ...fresh(), invitations: [{ ...mine, status: "sent" }] });
    expect(screen.getByText("Invitation to the Music Room sent")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
  });

  it("goes into the room they joined you in", () => {
    const joined: DuoInvitation = {
      ...invitation,
      from: "me",
      room: "music",
      activity: null,
      status: "accepted",
      respondedAt: NOW - 60_000,
    };
    open({ ...fresh(), invitations: [joined] });
    expect(screen.getByText("Kavya joined you in the Music Room")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
  });

  it("lands the staple only on the visit the Match Moment hands over", () => {
    const { container, unmount } = open(fresh(), { state: { fromMatch: true } });
    expect(staple(container)).toHaveClass("animate-stamp");
    unmount();
    const again = open(fresh());
    expect(staple(again.container)).not.toHaveClass("animate-stamp");
    expect(staple(again.container)).toHaveClass("-rotate-3");
  });

  it("lands the staple once: back from the chat, the hand-over is used up", () => {
    // Discover and Matches push the Duo with { fromMatch: true }. Coming Back to
    // that same history entry must be an ordinary visit: no staple landing again,
    // and no loading skipped as if the Match Moment had just handed over.
    const { container } = open(fresh(), { state: { fromMatch: true }, contentLoading: true });
    expect(staple(container)).toHaveClass("animate-stamp");
    expect(screen.queryByRole("status", { name: "Loading your Duo" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Write to Kavya…" }));
    fireEvent.click(screen.getByRole("button", { name: "Back from the chat" }));

    expect(screen.getByRole("heading", { level: 1, name: "Kavya" })).toBeInTheDocument();
    expect(staple(container)).not.toHaveClass("animate-stamp");
    expect(screen.getByRole("status", { name: "Loading your Duo" })).toBeInTheDocument();
  });

  it("still goes Back to Matches after the hand-over", () => {
    open(fresh(), { state: { fromMatch: true } });
    fireEvent.click(screen.getByRole("button", { name: "Back to Matches" }));
    expect(screen.getByText("The Matches tab")).toBeInTheDocument();
  });

  it("sets the staple down without landing it when motion is reduced", () => {
    motion.reduce = true;
    const { container } = open(fresh(), { state: { fromMatch: true } });
    expect(staple(container)).not.toHaveClass("animate-stamp");
    expect(staple(container)).toHaveClass("-rotate-3");
  });

  it("shows the Duo's shape while its history arrives", () => {
    open(fresh(), { contentLoading: true });
    expect(screen.getByRole("status", { name: "Loading your Duo" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Kavya" })).toBeInTheDocument();
    expect(screen.queryByText("Only you two can see this Duo")).not.toBeInTheDocument();
  });

  it("doesn't make the Match Moment wait for history a new Duo doesn't have", () => {
    open(fresh(), { state: { fromMatch: true }, contentLoading: true });
    expect(screen.queryByRole("status", { name: "Loading your Duo" })).not.toBeInTheDocument();
    expect(screen.getByText("Only you two can see this Duo")).toBeInTheDocument();
  });

  it("joins an invitation: answers yes and goes into the game", () => {
    open({ ...fresh(), invitations: [invitation] });
    fireEvent.click(screen.getByRole("button", { name: "Join Kavya" }));
    expect(app.respondToInvitation).toHaveBeenCalledWith("duo-1", "inv-1", true);
    expect(screen.getByText("At /duo/duo-1/play/book_cricket")).toBeInTheDocument();
    expect(openRoom).not.toHaveBeenCalled();
  });

  it("says Not now kindly: answers no, stays here", () => {
    open({ ...fresh(), invitations: [invitation] });
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(app.respondToInvitation).toHaveBeenCalledWith("duo-1", "inv-1", false);
    expect(toast).toHaveBeenCalledWith({
      title: "No rush",
      description: "Kavya will see you'll join another time.",
    });
    expect(openRoom).not.toHaveBeenCalled();
  });
});

describe("inviting Kavya to listen or watch together", () => {
  const mine = (over: Partial<DuoInvitation> = {}): DuoInvitation => ({
    ...invitation,
    id: "inv-2",
    from: "me",
    room: "music",
    activity: null,
    status: "sent",
    ...over,
  });
  const inviteTo = (room: string) => screen.queryByRole("button", { name: `Invite Kavya to the ${room}` });

  it("invites Kavya into the Music Room from its tile, and says so", async () => {
    open(fresh());
    const button = inviteTo("Music Room");
    expect(button).toHaveTextContent("Invite Kavya");
    fireEvent.click(button!);
    expect(app.sendInvitation).toHaveBeenCalledWith("duo-1", "music", null);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Invited Kavya to the Music Room" }));
  });

  it("invites Kavya into the Movie Room the same way", async () => {
    open(fresh());
    fireEvent.click(inviteTo("Movie Room")!);
    expect(app.sendInvitation).toHaveBeenCalledWith("duo-1", "movie", null);
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Invited Kavya to the Movie Room" }));
  });

  it("sends one invitation for a double tap", () => {
    app.sendInvitation.mockImplementation(() => new Promise<undefined>(() => undefined));
    open(fresh());
    fireEvent.click(inviteTo("Music Room")!);
    fireEvent.click(inviteTo("Music Room")!);
    expect(app.sendInvitation).toHaveBeenCalledOnce();
  });

  it("says so when Kavya has already invited you there", async () => {
    app.sendInvitation.mockImplementation(async () => {
      throw new ApiError({ kind: "http", status: 409, code: "invitation_waiting", title: "They invited you first." });
    });
    open(fresh());
    fireEvent.click(inviteTo("Music Room")!);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Kavya already invited you there", description: undefined }),
    );
  });

  it("shows yours as Invited while it waits, and how it's going up top", () => {
    const { unmount } = open({ ...fresh(), invitations: [mine()] });
    expect(inviteTo("Music Room")).not.toBeInTheDocument();
    expect(screen.getByText("Invited")).toBeInTheDocument();
    expect(screen.getByText("Invitation to the Music Room sent")).toBeInTheDocument();
    // Still free to ask them to a film.
    expect(inviteTo("Movie Room")).toBeInTheDocument();
    unmount();

    open({ ...fresh(), invitations: [mine({ status: "pending" })] });
    expect(screen.getByText("Invited")).toBeInTheDocument();
    expect(screen.getByText("Waiting for Kavya…")).toBeInTheDocument();
  });

  it("offers it again once Kavya said not now, or it ran out, and says which", () => {
    const { unmount } = open({
      ...fresh(),
      invitations: [mine({ status: "declined", respondedAt: NOW - 60_000 })],
    });
    expect(inviteTo("Music Room")).toBeInTheDocument();
    expect(screen.getByText("Kavya can't right now. Maybe later.")).toBeInTheDocument();
    unmount();

    open({ ...fresh(), invitations: [mine({ status: "expired" })] });
    expect(inviteTo("Music Room")).toBeInTheDocument();
    expect(screen.getByText("Your invitation to the Music Room expired")).toBeInTheDocument();
  });

  it("offers no invitation into the room Kavya's in, and says she's there", () => {
    open(fresh(), { presence: { state: "in_activity", room: "music", activity: null } });
    expect(inviteTo("Music Room")).not.toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /^Music/ })).getByText("Kavya's here now")).toBeInTheDocument();
    expect(inviteTo("Movie Room")).toBeInTheDocument();
  });

  it("leaves Kavya's own invitation to Join, and Join takes you into the room", () => {
    const hers: DuoInvitation = { ...invitation, room: "music", activity: null };
    open({ ...fresh(), invitations: [hers] });
    expect(inviteTo("Music Room")).not.toBeInTheDocument();
    const move = screen.getByRole("group", { name: "Your move" });
    expect(within(move).getByText("Kavya invited you to the Music Room.")).toBeInTheDocument();
    fireEvent.click(within(move).getByRole("button", { name: "Join Kavya" }));
    expect(app.respondToInvitation).toHaveBeenCalledWith("duo-1", "inv-1", true);
    expect(openRoom).toHaveBeenCalledWith("music", null, duoRoomPath("duo-1", "music"));
  });

  it("offers no Join on Kavya's invitation once it has run out, and the tile offers Invite", () => {
    // The server still calls it pending; by the app's clock it ran out a minute ago.
    const hers: DuoInvitation = { ...invitation, room: "music", activity: null, expiresAt: NOW - 60_000 };
    open({ ...fresh(), invitations: [hers] });
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Join Kavya" })).not.toBeInTheDocument();
    expect(inviteTo("Music Room")).toBeInTheDocument();
    expect(app.seeInvitation).not.toHaveBeenCalled();
  });

  it("goes into the room once Kavya has joined you there", () => {
    open({ ...fresh(), invitations: [mine({ status: "accepted", respondedAt: NOW - 60_000 })] });
    expect(screen.getByText("Kavya joined you in the Music Room")).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Go" });
    // A two-letter word, given its 44px each way.
    expect(go).toHaveClass("min-h-11", "min-w-11");
    fireEvent.click(go);
    expect(openRoom).toHaveBeenCalledWith("music", null, duoRoomPath("duo-1", "music"));
  });
});

describe("Do it again, from a kept stub", () => {
  const kept = (type: SharedMoment["type"], room: SharedMoment["room"], title: string): SharedMoment => ({
    id: `m-${type}`,
    room,
    type,
    title,
    detail: "",
    createdAt: NOW - 60_000,
    runId: `r-${type}`,
  });

  it("opens the game the stub came from, not the Games list", () => {
    open({ ...fresh(), moments: [kept("book_cricket", "games", "Kavya won by 12 runs.")] });
    fireEvent.click(screen.getByRole("button", { name: /^Book Cricket/ }));
    fireEvent.click(screen.getByRole("button", { name: /Do it again/ }));
    expect(screen.getByText("At /duo/duo-1/play/book_cricket")).toBeInTheDocument();
  });

  it("opens Campus Bingo itself, not the Campus room nothing links to", () => {
    open({ ...fresh(), moments: [kept("campus_bingo", "campus", "You both marked the canteen.")] });
    fireEvent.click(screen.getByRole("button", { name: /^Campus Bingo/ }));
    fireEvent.click(screen.getByRole("button", { name: /Do it again/ }));
    expect(screen.getByText("At /duo/duo-1/play/campus_bingo")).toBeInTheDocument();
  });

  it("opens the room for a song you both loved", () => {
    open({ ...fresh(), moments: [kept("song_loved", "music", "You both loved Monsoon Letters.")] });
    fireEvent.click(screen.getByRole("button", { name: /^Music Room/ }));
    fireEvent.click(screen.getByRole("button", { name: /Do it again/ }));
    expect(openRoom).toHaveBeenCalledWith("music", null, duoRoomPath("duo-1", "music"));
  });
});

describe("Not now, from the keyboard", () => {
  /** The home, re-rendered as the Duo changes (the answer landing), in one router. */
  function home(duo: Duo) {
    return (
      <MemoryRouter initialEntries={[`/duo/${duo.id}`]}>
        <Routes>
          <Route element={<Outlet context={context(duo, [], false, UNKNOWN_PRESENCE)} />}>
            <Route path="/duo/:duoId" element={<DuoHome />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  }
  const declined: DuoInvitation = { ...invitation, status: "declined", respondedAt: NOW };
  const sps: StonePaperScissorsRun = {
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
    partnerThrew: true,
    winner: null,
  };

  it("moves focus to what's waiting next once the invitation goes", () => {
    const view = render(home({ ...fresh(), invitations: [invitation], runs: [sps] }));
    const notNow = screen.getByRole("button", { name: "Not now" });
    notNow.focus();
    fireEvent.click(notNow);
    view.rerender(home({ ...fresh(), invitations: [declined], runs: [sps] }));
    const move = screen.getByRole("group", { name: "Your move" });
    expect(within(move).getByRole("button", { name: "Play" })).toHaveFocus();
  });

  it("moves focus to the next section once nothing is left waiting", () => {
    const view = render(home({ ...fresh(), invitations: [invitation] }));
    const notNow = screen.getByRole("button", { name: "Not now" });
    notNow.focus();
    fireEvent.click(notNow);
    view.rerender(home({ ...fresh(), invitations: [declined] }));
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Start with a game" })).toHaveFocus();
  });

  it("leaves focus alone if it has moved on meanwhile", () => {
    const view = render(home({ ...fresh(), invitations: [invitation] }));
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    const write = screen.getByRole("button", { name: "Write to Kavya…" });
    write.focus();
    view.rerender(home({ ...fresh(), invitations: [declined] }));
    expect(write).toHaveFocus();
  });
});

describe("opening a game from the home", () => {
  const arrivedWith = () => JSON.parse(screen.getByTestId("arrived-with").textContent ?? "null") as unknown;

  it("lifts tonight's drawing into the game's cover, as Games does", () => {
    open(fresh());
    fireEvent.click(screen.getByRole("button", { name: "Play This or That" }));
    expect(screen.getByText("At /duo/duo-1/play/this_or_that")).toBeInTheDocument();
    expect(arrivedWith()).toEqual({ canGoBack: true, launched: true });
    // The drawing's own square, not the Play button, and no room overlay.
    expect(lift.capture).toHaveBeenCalledOnce();
    expect(lift.capture.mock.calls[0]?.[0]).toBeInstanceOf(HTMLSpanElement);
    expect(openRoom).not.toHaveBeenCalled();
  });

  it("lifts a rail game's drawing, held at its game's own crook", () => {
    open(fresh());
    const rail = screen.getByRole("list", { name: "More games" });
    const [first] = within(rail).getAllByRole("listitem");
    const button = within(first!).getByRole("button");
    const sheet = button.querySelector<HTMLElement>("span > span");
    const kind = Object.keys(GAME_TILT).find((k) => button.textContent?.startsWith(ACTIVITIES[k as ActivityKind].title));
    expect(kind).toBeDefined();
    expect(sheet?.style.rotate).toBe(`${GAME_TILT[kind as ActivityKind]}deg`);
    fireEvent.click(button);
    expect(lift.capture).toHaveBeenCalledWith(button.firstElementChild);
    expect(arrivedWith()).toEqual({ canGoBack: true, launched: true });
  });

  it("spends the hand-over once Back has come home, so a later return fades in as usual", () => {
    open(fresh(), { state: { canGoBack: true } });
    fireEvent.click(screen.getByRole("button", { name: "Play This or That" }));
    fireEvent.click(screen.getByRole("button", { name: "Back from there" }));
    expect(screen.getByRole("heading", { level: 1, name: "Kavya" })).toBeInTheDocument();
    expect(JSON.parse(screen.getByTestId("home-entry").textContent ?? "null")).toEqual({ canGoBack: true });
  });

  it("goes straight into a game under way, with nothing to lift", () => {
    const sps: StonePaperScissorsRun = {
      id: "sps-1",
      kind: "stone_paper_scissors",
      status: "inProgress",
      startedBy: "me",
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
    };
    open({ ...fresh(), runs: [sps] });
    const move = screen.getByRole("group", { name: "Your move" });
    fireEvent.click(within(move).getByRole("button", { name: "Continue" }));
    expect(screen.getByText("At /duo/duo-1/play/stone_paper_scissors")).toBeInTheDocument();
    expect(arrivedWith()).toEqual({ canGoBack: true });
    expect(lift.capture).not.toHaveBeenCalled();
  });

  it("doesn't lift with reduced motion", () => {
    motion.reduce = true;
    open(fresh());
    fireEvent.click(screen.getByRole("button", { name: "Play This or That" }));
    expect(screen.getByText("At /duo/duo-1/play/this_or_that")).toBeInTheDocument();
    expect(arrivedWith()).toEqual({ canGoBack: true });
    expect(lift.capture).not.toHaveBeenCalled();
  });

  it("doesn't lift into a finish you haven't seen: it opens on that finish, with no cover to land on", () => {
    const likely: WhoMoreLikelyRun = {
      id: "wml-home-missed",
      kind: "who_more_likely",
      status: "completed",
      startedBy: "them",
      startedAt: NOW - 600_000,
      updatedAt: NOW - 60_000,
      completedAt: NOW - 60_000,
      ended: false,
      version: 9,
      moment: null,
      questionIds: ["wml-proxy-attendance"],
      rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }],
      sealed: [],
      partnerAnswered: [],
    };
    open({ ...fresh(), runs: [likely] });
    const rail = screen.getByRole("list", { name: "More games" });
    const drawing = within(rail)
      .getAllByRole("button")
      .find((button) => button.textContent?.startsWith(ACTIVITIES.who_more_likely.title));
    expect(drawing).toBeDefined();
    fireEvent.click(drawing as HTMLElement);
    expect(screen.getByText("At /duo/duo-1/play/who_more_likely")).toBeInTheDocument();
    expect(arrivedWith()).toEqual({ canGoBack: true });
    expect(lift.capture).not.toHaveBeenCalled();
  });

  it("still opens tonight's question over its room: it's not a game", () => {
    open(fresh());
    fireEvent.click(screen.getByRole("button", { name: "Answer tonight's question" }));
    expect(openRoom).toHaveBeenCalledWith("questions", expect.any(HTMLElement), duoActivityPath("duo-1", "our_questions"));
  });
});

describe("Hang out at a phone's 200% text", () => {
  it("sits two across, and tonight's drawing above its words, when Android's text size leaves too little room", async () => {
    // A 411px phone: 379px of column. A rem container query reads that as wide at any text size.
    layOut(379, 32);
    open({ ...fresh(), roomVisits: { hangout: NOW - 1000 } });
    await afterLayout();
    const section = screen.getByRole("heading", { level: 2, name: "Hang out" }).closest("section")!;
    const grid = section.querySelector("[class~='group/hangout']");
    expect(grid).toHaveAttribute("data-narrow");
    expect(grid?.firstElementChild?.className).toContain("group-data-[narrow]/hangout:grid-cols-2");
    expect(document.querySelector("[class~='group/tonight']")).toHaveAttribute("data-narrow");
    document.documentElement.style.fontSize = "";
  });

  it("sizes its drawings in px, with their px box, so they never grow onto the names under them", () => {
    open({ ...fresh(), roomVisits: { hangout: NOW - 1000 } });
    const section = screen.getByRole("heading", { level: 2, name: "Hang out" }).closest("section")!;
    const boxes = section.querySelectorAll<HTMLElement>("[aria-hidden='true'].relative");
    expect(boxes).toHaveLength(3);
    // rem units, and Tailwind's spacing scale (h-16, top-3…), grow with the root's text.
    const remSized = /(^|\s)(-?(top|left|right|bottom|inset|inset-x|inset-y|h|w|mt|pt|size)-(?!0(\s|$))\d|[^\s]*\d(\.\d+)?rem)/;
    for (const box of boxes) {
      expect(box.className).toMatch(/h-\[92px\]/);
      for (const el of box.querySelectorAll<HTMLElement>("*")) {
        expect(el.getAttribute("class") ?? "").not.toMatch(remSized);
      }
    }
  });

  it("writes the drawings' words smaller by as much as Android's text size grows them, so they're drawn their own size", async () => {
    // Android's text size grows px text too: "ADMIT 2" was cut off at the top, the note read "chai / or".
    layOut(379, 32);
    open({ ...fresh(), roomVisits: { hangout: NOW - 1000 } });
    await afterLayout();
    const section = screen.getByRole("heading", { level: 2, name: "Hang out" }).closest("section")!;
    const grid = section.querySelector<HTMLElement>("[class~='group/hangout']")!;
    expect(grid.style.getPropertyValue("--unzoom")).toBe("0.5");
    for (const words of ["ADMIT 2", "pick a film", "chai or a walk?"]) {
      expect(within(section).getByText(words).className).toMatch(/text-\[length:calc\([\d.]+px\*var\(--unzoom,1\)\)\]/);
    }
    document.documentElement.style.fontSize = "";
  });
});

describe("the first Duo's welcome", () => {
  function home(duo: Duo, contentLoading: boolean) {
    return (
      <MemoryRouter initialEntries={[`/duo/${duo.id}`]}>
        <Routes>
          <Route element={<Outlet context={context(duo, [], contentLoading, UNKNOWN_PRESENCE)} />}>
            <Route path="/duo/:duoId" element={<DuoHome />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
  }
  const played: SharedMoment = {
    id: "m1",
    room: "games",
    type: "this_or_that",
    title: "You both picked tea.",
    detail: "",
    createdAt: NOW - 60_000,
    runId: "r1",
  };

  beforeEach(() => {
    app.flags.firstDuoWelcomeSeen = false;
    motion.reduce = true; // the welcome comes at once
  });
  afterEach(() => {
    app.flags.firstDuoWelcomeSeen = true;
  });

  it("welcomes a Duo that's new once its history is here", async () => {
    const view = render(home(fresh(), true));
    view.rerender(home(fresh(), false));
    expect(await screen.findByRole("dialog", { name: "Welcome to your Duo." })).toBeInTheDocument();
  });

  it("doesn't welcome a Duo whose history turns out to have games in it", async () => {
    // While it loads the Duo looks empty; then its moments arrive.
    const view = render(home(fresh(), true));
    view.rerender(home({ ...fresh(), moments: [played] }, false));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("dialog", { name: "Welcome to your Duo." })).not.toBeInTheDocument();
  });
});
