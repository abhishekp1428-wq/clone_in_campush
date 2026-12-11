import { fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { DiscoveryProfile, Duo, ProfileId, TicTacToeRun } from "@/types";
import DuoRoom from "./DuoRoom";

const NOW = Date.parse("2026-11-20T18:00:00Z");

const app = { clock: NOW, enterRoom: vi.fn(), leaveRoom: vi.fn() };
vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const kavya = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Kavya",
  interests: [],
  vibes: [],
  campusRhythm: [],
  firstHangout: [],
} as unknown as DiscoveryProfile;

function context(duo: Duo): DuoContext {
  return {
    duo,
    profile: kavya,
    signals: [],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    playback: {} as DuoContext["playback"],
    contentLoading: false,
    openRoom: vi.fn(),
  };
}

/** Where a game opened to, and with what in its history entry. */
function Cover() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="cover">{JSON.stringify(location.state)}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Back from the cover
      </button>
    </>
  );
}

/** The Games screen's own history entry. */
function GamesEntry() {
  const location = useLocation();
  return <p data-testid="games-entry">{JSON.stringify(location.state)}</p>;
}

function open(duo: Duo) {
  return render(
    <MemoryRouter initialEntries={["/duo/duo-1", { pathname: "/duo/duo-1/room/games", state: { canGoBack: true } }]} initialIndex={1}>
      <Routes>
        <Route element={<Outlet context={context(duo)} />}>
          <Route path="/duo/:duoId" element={<p>The Duo home</p>} />
          <Route
            path="/duo/:duoId/room/:room"
            element={
              <>
                <DuoRoom />
                <GamesEntry />
              </>
            }
          />
          <Route path="/duo/:duoId/play/:activity" element={<Cover />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const duo = (): Duo => newDuo("duo-1", kavya.id, NOW - 86_400_000);

beforeEach(() => {
  vi.clearAllMocks();
  motion.reduce = false;
});

describe("the games room", () => {
  it("is the Games screen", () => {
    open(duo());
    expect(screen.getByRole("heading", { level: 1, name: "Games" })).toBeInTheDocument();
    expect(app.enterRoom).toHaveBeenCalledWith("duo-1", "games", null);
  });

  it("opens a game's cover, which lifts in from the row and knows its way back", () => {
    open(duo());
    fireEvent.click(screen.getByRole("button", { name: "Book Cricket" }));
    expect(JSON.parse(screen.getByTestId("cover").textContent ?? "null")).toEqual({
      canGoBack: true,
      from: "games",
      launched: true,
    });
  });

  it("spends `launched` on its own entry once it's back under the drawing", () => {
    open(duo());
    fireEvent.click(screen.getByRole("button", { name: "Book Cricket" }));
    fireEvent.click(screen.getByRole("button", { name: "Back from the cover" }));
    expect(screen.getByRole("heading", { level: 1, name: "Games" })).toBeInTheDocument();
    // Back on Games, its entrance was skipped (the drawing lands on its row); nothing more to skip.
    expect(JSON.parse(screen.getByTestId("games-entry").textContent ?? "null")).toEqual({ canGoBack: true });
    // Out and back again, that's how it stays.
    fireEvent.click(screen.getByRole("button", { name: "Book Cricket" }));
    expect(JSON.parse(screen.getByTestId("cover").textContent ?? "null")).toMatchObject({ launched: true });
  });

  it("opens a finish you haven't seen plainly: no lift, so neither entry is marked launched", () => {
    const finished: TicTacToeRun = {
      id: "ttt-room-missed",
      kind: "tic_tac_toe",
      status: "completed",
      startedBy: "them",
      startedAt: NOW - 600_000,
      updatedAt: NOW - 60_000,
      completedAt: NOW - 60_000,
      ended: false,
      version: 9,
      moment: null,
      mark: "x",
      board: ["me", "me", "me", "them", "them", null, null, null, null],
      moves: [],
      turn: null,
      line: [0, 1, 2],
      winner: "me",
    };
    open({ ...duo(), runs: [finished] });
    fireEvent.click(screen.getByRole("button", { name: "Tic-tac-toe" }));
    // The finish page has its own entrance: nothing flies in, and nothing will fly home.
    expect(JSON.parse(screen.getByTestId("cover").textContent ?? "null")).toEqual({
      canGoBack: true,
      from: "games",
    });
    fireEvent.click(screen.getByRole("button", { name: "Back from the cover" }));
    expect(JSON.parse(screen.getByTestId("games-entry").textContent ?? "null")).toEqual({ canGoBack: true });
  });

  it("opens it plainly with reduced motion", () => {
    motion.reduce = true;
    open(duo());
    fireEvent.click(screen.getByRole("button", { name: "Book Cricket" }));
    expect(JSON.parse(screen.getByTestId("cover").textContent ?? "null")).toEqual({
      canGoBack: true,
      from: "games",
    });
  });

  it("goes back to the Duo", () => {
    open(duo());
    fireEvent.click(screen.getByRole("button", { name: "Back to your Duo" }));
    expect(screen.getByText("The Duo home")).toBeInTheDocument();
  });
});
