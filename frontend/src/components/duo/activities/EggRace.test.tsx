import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fixture from "@/lib/games/maze.fixture.json";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { Duo, EggRaceRun, ProfileId } from "@/types";
import { EggRace } from "./EggRace";
import type { ActivityScreenProps } from "./types";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

const answer = vi.fn(async (..._args: unknown[]): Promise<unknown> => ({}));
const handle: { run: EggRaceRun | undefined } = { run: undefined };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, error: null, limit: null, busy: false, answer, end: vi.fn(), restart: vi.fn() }),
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
const race = (over: Partial<EggRaceRun> = {}): EggRaceRun => ({
  ...base,
  kind: "egg_race",
  cols: fixture.cols,
  rows: fixture.rows,
  walls: fixture.walls,
  start: [0, 0],
  egg: [11, 15],
  mine: null,
  theirs: null,
  partnerFinished: false,
  winner: null,
  ...over,
});
const duo: Duo = newDuo("duo-1", "p" as ProfileId, 1);
const NAME = { U: "Up", R: "Right", D: "Down", L: "Left" } as const;

function props(): ActivityScreenProps {
  return {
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
}

function show(r: EggRaceRun) {
  handle.run = r;
  return render(<EggRace {...props()} />);
}

function playToTheEgg() {
  for (const move of fixture.solution) {
    press(move as keyof typeof NAME);
    act(() => vi.advanceTimersByTime(100));
  }
}

const press = (move: keyof typeof NAME) => fireEvent.click(screen.getByRole("button", { name: NAME[move] }));

beforeEach(() => {
  vi.useFakeTimers();
  answer.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("Egg Race", () => {
  it("moves with the arrow buttons and says where you are", () => {
    show(race());
    expect(screen.getByText(/^Row 1, column 1\./)).toBeInTheDocument();
    const first = fixture.solution[0] as keyof typeof NAME;
    press(first);
    expect(screen.queryByText(/^Row 1, column 1\./)).not.toBeInTheDocument();
  });

  it("stays put on a move into a wall", () => {
    show(race());
    press("U"); // the outer wall
    expect(screen.getByText(/^Row 1, column 1\./)).toBeInTheDocument();
    // The bump left nothing behind: the next real move still moves.
    press(fixture.solution[0] as keyof typeof NAME);
    expect(screen.queryByText(/^Row 1, column 1\./)).not.toBeInTheDocument();
  });

  it("starts the clock on the first move", () => {
    show(race());
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByText("0:00.0")).toBeInTheDocument();
    press(fixture.solution[0] as keyof typeof NAME);
    act(() => vi.advanceTimersByTime(1500));
    expect(screen.getByText("0:01.5")).toBeInTheDocument();
  });

  it("sends the path once on reaching the egg", () => {
    show(race());
    for (const move of fixture.solution) {
      press(move as keyof typeof NAME);
      act(() => vi.advanceTimersByTime(100));
    }
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer).toHaveBeenCalledWith("run", {
      type: "race",
      moves: fixture.solution,
      timeMs: 100 * (fixture.solution.length - 1),
    });
  });

  it("keeps the other person's time hidden until both have finished", () => {
    show(race({ mine: { moves: fixture.solution, timeMs: 38_000 }, partnerFinished: true, status: "waitingForPartner" }));
    expect(screen.getByText(/You found the egg\./)).toBeInTheDocument();
    expect(screen.getByText("38.0 s")).toBeInTheDocument();
    expect(screen.queryByText(/41/)).not.toBeInTheDocument();
  });

  it("reveals both times and who found it first", () => {
    show(
      race({
        status: "completed",
        completedAt: 2,
        mine: { moves: fixture.solution, timeMs: 38_000 },
        theirs: { moves: fixture.solution, timeMs: 41_260 },
        partnerFinished: true,
        winner: "me",
      }),
    );
    expect(screen.getByRole("heading", { name: "You found it first." })).toBeInTheDocument();
    expect(screen.getByText("38.0 s")).toBeInTheDocument();
    expect(screen.getByText("41.3 s")).toBeInTheDocument();
  });

  it("starts the next maze afresh on a rematch", () => {
    const view = show(race());
    playToTheEgg();
    expect(answer).toHaveBeenCalledTimes(1);
    handle.run = race({ id: "run-2" });
    view.rerender(<EggRace {...props()} />);
    expect(screen.getByText("0:00.0")).toBeInTheDocument();
    press(fixture.solution[0] as keyof typeof NAME);
    expect(screen.queryByText(/^Row 1, column 1\./)).not.toBeInTheDocument();
  });

  it("offers to send again when the path didn't reach the server", async () => {
    answer.mockResolvedValueOnce(null);
    show(race());
    playToTheEgg();
    await act(async () => undefined);
    const again = screen.getByRole("button", { name: "Send again" });
    answer.mockResolvedValueOnce({});
    fireEvent.click(again);
    expect(answer).toHaveBeenCalledTimes(2);
    expect(answer.mock.calls[1]).toEqual(answer.mock.calls[0]);
  });
});
