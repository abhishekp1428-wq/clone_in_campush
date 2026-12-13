import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import type * as GameMarks from "@/components/duo/games/marks";
import type * as ActivitiesConfig from "@/config/activities";
import { lazy } from "react";
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { ApiError } from "@/services/api";
import { newDuo } from "@/state/duo/model";
import type {
  BookCricketRun,
  DiscoveryProfile,
  Duo,
  DuoActivityRun,
  NameFieldResult,
  NameGameRun,
  NameRound,
  NeverHaveIEverRun,
  ProfileId,
  ThisOrThatRun,
  TicTacToeRun,
  WhoMoreLikelyRun,
} from "@/types";
import DuoActivity from "./DuoActivity";

const NOW = Date.parse("2026-11-20T18:00:00Z");

const app = {
  clock: NOW,
  enterRoom: vi.fn(),
  leaveRoom: vi.fn(),
  sendInvitation: vi.fn(async () => undefined),
  // A game screen that opens asks the server for its run: here it never answers.
  startActivity: vi.fn(() => new Promise<never>(() => undefined)),
  answerActivity: vi.fn(),
  endActivity: vi.fn(),
  setStarter: vi.fn(),
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const toast = vi.fn();
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

// Every game in the catalogue has its screen now. So the fallback for one that
// hasn't stays covered, the config (and the cover's drawings) learn one more
// game, Ludo, which no screen plays.
vi.mock("@/config/activities", async (importOriginal) => {
  const actual = await importOriginal<typeof ActivitiesConfig>();
  const ACTIVITIES = { ...actual.ACTIVITIES, carrom: { ...actual.ACTIVITIES.book_cricket, kind: "carrom", title: "Carrom" } };
  return {
    ...actual,
    ACTIVITIES,
    isActivityKind: (value: string | undefined) => value !== undefined && Object.hasOwn(ACTIVITIES, value),
  };
});
vi.mock("@/components/duo/games/marks", async (importOriginal) => {
  const actual = await importOriginal<typeof GameMarks>();
  return { ...actual, GAME_MARKS: { ...actual.GAME_MARKS, carrom: actual.GAME_MARKS.book_cricket } };
});

// The screens themselves have their own tests: here, only which one opens.
// `arriving.hold` keeps This or That's code from ever arriving, as on a slow network.
const arriving = { hold: false };
const NeverArrives = lazy(() => new Promise<never>(() => undefined));
vi.mock("@/components/duo/activities/ThisOrThat", () => ({
  ThisOrThat: () => (arriving.hold ? <NeverArrives /> : <p>The This or That screen</p>),
}));
vi.mock("@/components/duo/activities/WouldYouRather", () => ({
  WouldYouRather: () => <p>The Would You Rather screen</p>,
}));
vi.mock("@/components/duo/activities/WrittenAnswer", () => ({
  OurQuestions: () => <p>The Questions screen</p>,
  CampusMemory: () => <p>The Campus Memories screen</p>,
}));

// The question deck of This or That, held back or failed as a test says; a game with no deck is never held.
const questions = { ready: true, failed: false, retry: vi.fn() };
vi.mock("@/hooks/useDeck", () => ({
  useDeck: (kind: string | null) => (kind === null ? { ready: true, failed: false, retry: vi.fn() } : questions),
}));

const kavya = { id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId, name: "Kavya" } as DiscoveryProfile;

function context(duo: Duo, contentLoading = false): DuoContext {
  return {
    duo,
    profile: kavya,
    signals: [],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    playback: {} as DuoContext["playback"],
    contentLoading,
    openRoom: vi.fn(),
  };
}

/** Straight on to another game, as a link from inside one would. */
function NextGame({ kind }: { kind: string }) {
  const navigate = useNavigate();
  return (
    <button type="button" onClick={() => navigate(`/duo/duo-1/play/${kind}`)}>
      {`Go to ${kind}`}
    </button>
  );
}

/** The game's own history entry, as it stands. */
function GameEntry() {
  return <p data-testid="game-entry">{JSON.stringify(useLocation().state)}</p>;
}

function open(
  kind: string,
  duo: Duo = fresh(),
  { contentLoading = false, state = null as unknown, next = "", entry = false } = {},
) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: `/duo/${duo.id}/play/${kind}`, state }]}>
      <Routes>
        <Route element={<Outlet context={context(duo, contentLoading)} />}>
          <Route path="/duo/:duoId" element={<p>The Duo home</p>} />
          <Route
            path="/duo/:duoId/play/:activity"
            element={
              <>
                <DuoActivity />
                {next && <NextGame kind={next} />}
                {entry && <GameEntry />}
              </>
            }
          />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const fresh = (over: Partial<Duo> = {}): Duo => ({ ...newDuo("duo-1", kavya.id, NOW - 86_400_000), ...over });

const underWay: ThisOrThatRun = {
  id: "tot-1",
  kind: "this_or_that",
  status: "inProgress",
  startedBy: "them",
  startedAt: NOW - 60_000,
  updatedAt: NOW - 30_000,
  completedAt: null,
  ended: false,
  version: 2,
  moment: null,
  questionIds: ["a", "b", "c", "d", "e"],
  hand: false,
  rounds: [],
  sealed: [],
  partnerAnswered: ["a"],
  partnerProgress: 1,
};

beforeEach(() => {
  vi.clearAllMocks();
  app.sendInvitation.mockImplementation(async () => undefined);
  arriving.hold = false;
  questions.ready = true;
  questions.failed = false;
});

describe("while a game's questions are still arriving", () => {
  it("opens on the cover as usual, since the cover needs no questions", () => {
    questions.ready = false;
    open("this_or_that");
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
  });

  it("holds the game on its own page saying it's opening, rather than draw it without its words", async () => {
    questions.ready = false;
    open("this_or_that", fresh({ runs: [underWay] }));
    expect(await screen.findByText("Opening the game…")).toBeInTheDocument();
    expect(screen.getByText("This or That")).toBeInTheDocument();
    expect(screen.queryByText("The This or That screen")).not.toBeInTheDocument();
  });

  it("says plainly when they can't be fetched, and tries again on request", async () => {
    questions.ready = false;
    questions.failed = true;
    open("this_or_that", fresh({ runs: [underWay] }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load the questions.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(questions.retry).toHaveBeenCalledTimes(1);
  });

  it("doesn't hold a game that has no questions to fetch", async () => {
    questions.ready = false;
    open("our_questions");
    expect(await screen.findByText("The Questions screen")).toBeInTheDocument();
  });
});

describe("while a game's code is still arriving", () => {
  it("says it's opening the game, on the game's own page, never the old Games Room", async () => {
    arriving.hold = true;
    open("this_or_that");
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("Opening the game…")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Opening the game…");
    expect(screen.getByText("This or That")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave the game" })).toBeInTheDocument();
    expect(screen.queryByText(/Games Room/)).not.toBeInTheDocument();
    expect(screen.queryByText("Play together.")).not.toBeInTheDocument();
  });

  it("says the same going straight back into a game under way", async () => {
    arriving.hold = true;
    open("this_or_that", fresh({ runs: [underWay] }));
    expect(await screen.findByText("Opening the game…")).toBeInTheDocument();
    expect(screen.queryByText(/Games Room/)).not.toBeInTheDocument();
  });
});

describe("opening a game", () => {
  it("opens on its cover", () => {
    open("book_cricket");
    expect(screen.getByRole("heading", { level: 1, name: "Book Cricket" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
  });

  it("plays from the cover", async () => {
    open("this_or_that");
    expect(screen.queryByText("The This or That screen")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("The This or That screen")).toBeInTheDocument();
  });

  it("goes straight back into a game already under way", async () => {
    open("this_or_that", fresh({ runs: [underWay] }));
    expect(await screen.findByText("The This or That screen")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });

  it("keeps a game without its screen yet on the cover, and says so when played", () => {
    open("carrom");
    expect(screen.getByRole("heading", { level: 1, name: "Carrom" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByText("Couldn't open this game.")).toBeInTheDocument();
  });

  it("waits for the Duo's games before choosing the cover or the game", () => {
    open("this_or_that", fresh(), { contentLoading: true });
    expect(screen.getByRole("status")).toHaveTextContent("Opening the game…");
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });

  it("opens talk activities straight in: they're not games", async () => {
    open("our_questions");
    expect(await screen.findByText("The Questions screen")).toBeInTheDocument();
  });

  it("says plainly, on a game's page, that it can't open what it doesn't know", () => {
    open("not_a_game");
    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent("Couldn't open this game.");
    expect(error).toHaveTextContent("Nothing in your Duo was lost.");
    expect(within(error).getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave the game" })).toBeInTheDocument();
    // No room board, and no "ACTIVITY" kicker over it.
    expect(screen.queryByText("Activity")).not.toBeInTheDocument();
    fireEvent.click(within(error).getByRole("button", { name: "Back to your Duo" }));
    expect(screen.getByText("The Duo home")).toBeInTheDocument();
  });

  it("tells the other person which game you're in", () => {
    open("book_cricket");
    expect(app.enterRoom).toHaveBeenCalledWith("duo-1", "games", "book_cricket");
  });

  it("opens the next game on its own cover, when you go from one game straight to another", async () => {
    open("this_or_that", fresh(), { next: "book_cricket" });
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(await screen.findByText("The This or That screen")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to book_cricket" }));
    expect(screen.getByRole("heading", { level: 1, name: "Book Cricket" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    expect(app.startActivity).not.toHaveBeenCalled();
  });

  it("names where back goes: the games, when it came from them", () => {
    open("book_cricket", fresh(), { state: { canGoBack: true, from: "games" } });
    expect(screen.getByRole("button", { name: "Back to games" })).toBeInTheDocument();
  });

  it("spends `launched` on its own entry once it's open, so Forward back to it has an entrance", async () => {
    open("book_cricket", fresh(), { state: { canGoBack: true, from: "games", launched: true }, entry: true });
    const entry = () => JSON.parse(screen.getByTestId("game-entry").textContent ?? "null") as unknown;
    await waitFor(() => expect(entry()).toEqual({ canGoBack: true, from: "games" }));
    // The rest of the entry stays: back still knows where it goes.
    expect(screen.getByRole("button", { name: "Back to games" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Book Cricket" })).toBeInTheDocument();
  });
});

describe("inviting from a cover", () => {
  it("invites Kavya to this game, and says so", async () => {
    open("book_cricket");
    fireEvent.click(screen.getByRole("button", { name: "Invite Kavya" }));
    expect(app.sendInvitation).toHaveBeenCalledWith("duo-1", "games", "book_cricket");
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Invited Kavya to Book Cricket" }));
  });

  it("says so when Kavya has already invited you there", async () => {
    app.sendInvitation.mockImplementation(async () => {
      throw new ApiError({ kind: "http", status: 409, code: "invitation_waiting", title: "They invited you first." });
    });
    open("book_cricket");
    fireEvent.click(screen.getByRole("button", { name: "Invite Kavya" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ title: "Kavya already invited you there", description: undefined }),
    );
  });

  it("says plainly when it couldn't send", async () => {
    app.sendInvitation.mockImplementation(async () => {
      throw new ApiError({ kind: "http", status: 503, code: "unavailable", title: "Campus Crush is busy." });
    });
    open("book_cricket");
    fireEvent.click(screen.getByRole("button", { name: "Invite Kavya" }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't send that invitation" })),
    );
  });
});

// --- Ruling 31: a finish you didn't see -----------------------------------------

// What this device has shown is remembered for the session too, so every run here has an id of its own.
let runs = 0;
const runId = (kind: string) => `${kind}-${(runs += 1)}`;

const done = {
  status: "completed" as const,
  startedBy: "them" as const,
  startedAt: NOW - 600_000,
  updatedAt: NOW - 60_000,
  completedAt: NOW - 60_000,
  version: 9,
  moment: { id: "moment-1", createdAt: NOW - 60_000 },
  ended: false,
};

const field = (mine: string, theirs: string): NameFieldResult => ({ mine, mineScore: 10, theirs, theirsScore: 10 });
const sheet = (letter: string): NameRound => ({
  letter,
  fields: { name: field("Kavya", "Kiran"), place: field("Kochi", "Kota"), animal: field("Koel", "Kiwi"), thing: field("Kite", "Key") },
});
const npatDone = (): NameGameRun => ({
  ...done,
  id: runId("npat"),
  kind: "name_place_animal_thing",
  rounds: [sheet("K"), sheet("K"), sheet("K")],
  sealed: [],
  partnerAnswered: [],
  openRound: null,
  openLetter: null,
  openedAt: null,
  totals: { mine: 120, theirs: 120 },
  winner: "draw",
});

const cricketDone = (): BookCricketRun => ({
  ...done,
  id: runId("cricket"),
  kind: "book_cricket",
  batting: null,
  innings: [
    { batter: "them", balls: [{ page: 140, result: "out", runs: 0 }], total: 0, legalBalls: 0, out: true, done: true },
    { batter: "me", balls: [{ page: 146, result: "runs", runs: 6 }], total: 6, legalBalls: 1, out: false, done: true },
  ],
  target: 1,
  winner: "me",
});

const likelyDone = (): WhoMoreLikelyRun => ({
  ...done,
  id: runId("wml"),
  kind: "who_more_likely",
  questionIds: ["wml-proxy-attendance"],
  rounds: [{ questionId: "wml-proxy-attendance", mine: "me", theirs: "them" }],
  sealed: [],
  partnerAnswered: [],
});

const neverDone = (): NeverHaveIEverRun => ({
  ...done,
  id: runId("nhie"),
  kind: "never_have_i_ever",
  questionIds: ["nhie-bunked-lab-film"],
  rounds: [{ questionId: "nhie-bunked-lab-film", mine: true, theirs: false }],
  sealed: [],
  partnerAnswered: [],
});

const ticTacToeDone = (over: Partial<TicTacToeRun> = {}): TicTacToeRun => ({
  ...done,
  id: runId("ttt"),
  kind: "tic_tac_toe",
  mark: "x",
  board: ["me", "me", "me", null, "them", null, null, "them", null],
  moves: [],
  turn: null,
  line: [0, 1, 2],
  winner: "me",
  ...over,
});

const cover = () => screen.queryByRole("button", { name: "Start" });

// These open the real game screens, each its own lazily loaded module: on a busy machine the first
// can take more than findBy's default second to arrive.
const REAL_SCREEN = { timeout: 5000 };

describe("opening a game whose finish you didn't see (Ruling 31)", { timeout: 15_000 }, () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it.each<[string, () => DuoActivityRun, string]>([
    ["Name Place Animal Thing", npatDone, "Nobody takes it."],
    ["Book Cricket", cricketDone, "You take it."],
    ["Who's More Likely", likelyDone, "That's all of them."],
    ["Never Have I Ever", neverDone, "That's all of them."],
  ])("%s lands on its finish, not a new game", async (_, make, heading) => {
    const run = make();
    open(run.kind, fresh({ runs: [run] }));
    expect(await screen.findByRole("heading", { level: 1, name: heading }, REAL_SCREEN)).toBeInTheDocument();
    expect(cover()).not.toBeInTheDocument();
    expect(app.startActivity).not.toHaveBeenCalled();
  });

  it("shows the result stub, Rematch and Back to games on a scored game's finish", async () => {
    open("tic_tac_toe", fresh({ runs: [ticTacToeDone()] }));
    expect(await screen.findByText("You won", {}, REAL_SCREEN)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rematch" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to games" })).toBeInTheDocument();
  });

  it("opens on the cover once that finish has been on screen", async () => {
    const duo = fresh({ runs: [ticTacToeDone()] });
    const first = open("tic_tac_toe", duo);
    await screen.findByRole("heading", { level: 1, name: "You take it." }, REAL_SCREEN);
    first.unmount();
    open("tic_tac_toe", duo);
    expect(cover()).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "You take it." })).not.toBeInTheDocument();
  });

  it("opens an unseen finished Tic-tac-toe run on its screen, not the cover", async () => {
    open("tic_tac_toe", fresh({ runs: [ticTacToeDone()] }));
    expect(await screen.findByRole("heading", { level: 1, name: "You take it." }, REAL_SCREEN)).toBeInTheDocument();
    expect(await screen.findByText("You won", {}, REAL_SCREEN)).toBeInTheDocument();
    expect(cover()).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).not.toBeInTheDocument();
  });

  // The sealed games' finish is their own summary, not GameFinish: it records itself.
  it.each<[string, () => DuoActivityRun]>([
    ["Who's More Likely", likelyDone],
    ["Never Have I Ever", neverDone],
  ])("%s shows a missed summary once, then the cover", async (_, make) => {
    const run = make();
    const duo = fresh({ runs: [run] });
    const first = open(run.kind, duo);
    await screen.findByRole("heading", { level: 1, name: "That's all of them." }, REAL_SCREEN);
    first.unmount();
    open(run.kind, duo);
    expect(cover()).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "That's all of them." })).not.toBeInTheDocument();
  });

  it("remembers it on the device, under the run's own key", async () => {
    const run = ticTacToeDone();
    open("tic_tac_toe", fresh({ runs: [run] }));
    await screen.findByRole("heading", { level: 1, name: "You take it." }, REAL_SCREEN);
    expect(Number(window.localStorage.getItem(`campus_crush_finish_seen_v1:${run.id}`))).toBeGreaterThan(0);
  });

  it("goes on to the cover from Rematch, and the next game starts there", async () => {
    open("tic_tac_toe", fresh({ runs: [ticTacToeDone()] }));
    fireEvent.click(await screen.findByRole("button", { name: "Rematch" }, REAL_SCREEN));
    expect(cover()).toBeInTheDocument();
    expect(app.startActivity).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(app.startActivity).toHaveBeenCalledWith("duo-1", "tic_tac_toe"));
  });

  it("goes back from Back to games", async () => {
    open("tic_tac_toe", fresh({ runs: [ticTacToeDone()] }));
    fireEvent.click(await screen.findByRole("button", { name: "Back to games" }, REAL_SCREEN));
    expect(screen.getByText("The Duo home")).toBeInTheDocument();
  });

  it("shows nothing special for a game that was ended early", () => {
    open("tic_tac_toe", fresh({ runs: [ticTacToeDone({ winner: null, line: null, moment: null, ended: true })] }));
    expect(cover()).toBeInTheDocument();
  });

  it("still renders, and shows the finish only once, when storage refuses", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    const duo = fresh({ runs: [ticTacToeDone()] });
    const first = open("tic_tac_toe", duo);
    expect(await screen.findByRole("heading", { level: 1, name: "You take it." }, REAL_SCREEN)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rematch" })).toBeInTheDocument();
    first.unmount();
    open("tic_tac_toe", duo);
    expect(cover()).toBeInTheDocument();
  });
});
