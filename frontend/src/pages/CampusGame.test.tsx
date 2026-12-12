import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Services from "@/services";
import type { CampusGame } from "@/services";
import CampusGamePage from "./CampusGame";

// This or That's questions, held back or failed as a test says.
const questions = vi.hoisted(() => ({ ready: true, failed: false, retry: vi.fn() }));
vi.mock("@/hooks/useDeck", () => ({ useDeck: () => questions }));

const game = vi.hoisted(() => ({
  current: null as unknown as CampusGame,
}));
vi.mock("@/services", async (importOriginal) => {
  const real = await importOriginal<typeof Services>();
  return {
    ...real,
    realtime: { ...real.realtime, on: () => () => undefined },
    campusService: { ...real.campusService, game: async () => game.current, leave: async () => undefined },
  };
});

function open() {
  return render(
    <MemoryRouter initialEntries={["/campus/game/game-1"]}>
      <Routes>
        <Route path="/campus/game/:gameId" element={<CampusGamePage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  questions.ready = true;
  questions.failed = false;
  game.current = {
    id: "game-1",
    partner: { publicId: "p-1", name: "Kavya Rao", photoUrl: null },
    questionIds: ["tt-chai", "tt-calls"],
    round: 0,
    results: [],
    myPick: null,
    theyPicked: false,
    status: "playing",
    leftBy: null,
    expiresAt: Date.now() + 300_000,
  };
});

describe("a Campus game's questions", () => {
  it("are worded from the deck once it's in", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Late-night chai or morning coffee?" })).toBeInTheDocument();
  });

  it("are waited for, as the game is set up, rather than drawn as an id or an apology", async () => {
    questions.ready = false;
    open();
    expect(await screen.findByText("Setting up the game…")).toBeInTheDocument();
    expect(screen.queryByText(/tt-chai/)).not.toBeInTheDocument();
    expect(screen.queryByText("This question didn't load.")).not.toBeInTheDocument();
  });

  it("say plainly when they can't be fetched, and are fetched again on request", async () => {
    questions.ready = false;
    questions.failed = true;
    open();
    expect(await screen.findByText("Couldn't load the questions.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(questions.retry).toHaveBeenCalledTimes(1);
  });
});
