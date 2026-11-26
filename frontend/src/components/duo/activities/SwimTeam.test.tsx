import { act, fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Services from "@/services";
import type { ServerEvent } from "@/services/realtime/RealtimeClient";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { LANE_WIDTH, SWIMMER_RADIUS, gapAt } from "@/lib/games/swim";
import { newDuo } from "@/state/duo/model";
import type { Duo, ProfileId, SwimTeamRun } from "@/types";
import { SwimTeam } from "./SwimTeam";
import type { ActivityScreenProps } from "./types";

vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));

// The live connection, faked: what the screen sends, and events the test sends it.
const live = vi.hoisted(() => {
  const listeners = new Set<(event: unknown) => void>();
  return {
    listeners,
    on: (listener: (event: unknown) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    gameReady: vi.fn((..._args: unknown[]) => true),
    gameInput: vi.fn((..._args: unknown[]) => true),
    gameLeave: vi.fn((..._args: unknown[]) => true),
  };
});
vi.mock("@/services", async (importOriginal) => ({ ...(await importOriginal<typeof Services>()), realtime: live }));

const answer = vi.fn(async (..._args: unknown[]) => null);
const handle: { run: SwimTeamRun | undefined } = { run: undefined };
vi.mock("./useRun", () => ({
  useRun: () => ({ ...handle, error: null, limit: null, busy: false, answer, end: vi.fn(), restart: vi.fn() }),
}));
vi.mock("@/state/useApp", () => ({ useApp: () => ({ setStarter: vi.fn() }) }));

const DUO = "duo-1";
const RUN = "run-1";
/** A seed whose first barrier is across the middle: swimming straight hits it. */
const SEED = (() => {
  for (let seed = 1; seed < 500; seed += 1) {
    const [left, right] = gapAt(seed, 0);
    if (LANE_WIDTH / 2 - SWIMMER_RADIUS < left || LANE_WIDTH / 2 + SWIMMER_RADIUS > right) return seed;
  }
  throw new Error("no seed");
})();

const swim = (over: Partial<SwimTeamRun> = {}): SwimTeamRun => ({
  id: RUN,
  status: "inProgress",
  startedBy: "me",
  startedAt: 1,
  updatedAt: 1,
  completedAt: null,
  ended: false,
  version: 1,
  moment: null,
  kind: "swim_team",
  role: "left",
  seed: SEED,
  submitted: false,
  distance: null,
  ...over,
});
const duo: Duo = newDuo(DUO, "p" as ProfileId, 1);

function show(r: SwimTeamRun, here = true) {
  handle.run = r;
  const props: ActivityScreenProps = {
    duo,
    profile: {} as ActivityScreenProps["profile"],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: here ? { state: "in_activity", room: "games", activity: "swim_team" } : UNKNOWN_PRESENCE,
    live: here,
    onClose: vi.fn(),
    onTalk: vi.fn(),
  };
  return render(<SwimTeam {...props} />);
}

function hear(event: ServerEvent) {
  act(() => {
    for (const listener of live.listeners) listener(event);
  });
}

/** Both ready: the server starts the swim three seconds ahead. */
function start() {
  fireEvent.click(screen.getByRole("button", { name: "Ready" }));
  const now = new Date(Date.now()).toISOString();
  hear({
    type: "game:start",
    duoId: DUO,
    runId: RUN,
    seed: SEED,
    startAt: new Date(Date.now() + 3000).toISOString(),
    serverTime: now,
    at: now,
  });
}

/** Kavya's phone: its once-a-second keepalive, for `seconds` seconds. */
function kavyaHere(seconds: number) {
  for (let s = 0; s < seconds; s += 1) {
    act(() => vi.advanceTimersByTime(1000));
    const now = new Date(Date.now()).toISOString();
    hear({ type: "game:input", duoId: DUO, runId: RUN, tick: 0, steer: 0, serverTime: now, at: now });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  live.listeners.clear();
  live.gameReady.mockClear();
  live.gameInput.mockClear();
  live.gameLeave.mockClear();
  answer.mockClear();
});
afterEach(() => vi.useRealTimers());

describe("Swim Team", () => {
  it("needs the other person here to start", () => {
    show(swim(), false);
    expect(screen.getByRole("button", { name: "Ready" })).toBeDisabled();
    expect(screen.getByText("Kavya needs to be here too.")).toBeInTheDocument();
  });

  it("waits for both phones before it starts", () => {
    show(swim());
    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    expect(live.gameReady).toHaveBeenCalledWith(DUO, RUN);
    expect(screen.getByText("Waiting for Kavya…")).toBeInTheDocument();
  });

  it("counts down to the server's start, then swims", () => {
    show(swim());
    start();
    expect(screen.getByText("3")).toBeInTheDocument();
    kavyaHere(4);
    expect(screen.getByText(/^\d+ m$/)).toBeInTheDocument();
  });

  it("says which side you steer, and how far, in words", () => {
    show(swim({ role: "right" }));
    expect(screen.getByText(/You steer right/)).toBeInTheDocument();
  });

  it("sends a steer on change, and a keepalive each second", () => {
    show(swim());
    start();
    kavyaHere(3);
    const mine = screen.getByRole("button", { name: /Left · you/ });
    live.gameInput.mockClear();
    fireEvent.pointerDown(mine);
    act(() => vi.advanceTimersByTime(250));
    expect(live.gameInput).toHaveBeenCalledTimes(1);
    expect(live.gameInput.mock.calls[0]?.[3]).toBe(1);
    act(() => vi.advanceTimersByTime(1000));
    expect(live.gameInput.mock.calls.length).toBeGreaterThanOrEqual(2);
    fireEvent.pointerUp(mine);
    act(() => vi.advanceTimersByTime(250));
    expect(live.gameInput.mock.calls.at(-1)?.[3]).toBe(0);
  });

  it("pauses after five seconds without the other phone", () => {
    show(swim());
    start();
    kavyaHere(3);
    act(() => vi.advanceTimersByTime(5200));
    expect(screen.getByText(/Waiting for Kavya…/)).toBeInTheDocument();
    expect(answer).not.toHaveBeenCalled();
  });

  it("ends where you got to after twenty seconds without them", () => {
    show(swim());
    start();
    kavyaHere(3);
    act(() => vi.advanceTimersByTime(20_500));
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0]?.[1]).toMatchObject({ type: "swim_result", dropped: true });
  });

  it("tells the other phone when it leaves mid-swim", () => {
    const { unmount } = show(swim());
    start();
    kavyaHere(3);
    unmount();
    expect(live.gameLeave).toHaveBeenCalledWith(DUO, RUN);
  });

  it("sends the result once when the swimmer hits something", () => {
    show(swim());
    start();
    kavyaHere(12);
    expect(answer).toHaveBeenCalledTimes(1);
    expect(answer.mock.calls[0]?.[1]).toMatchObject({ type: "swim_result", dropped: false });
  });

  it("finishes with how far you swam together", () => {
    show(swim({ status: "completed", completedAt: 2, submitted: true, distance: 212_700 }));
    expect(screen.getByRole("heading", { name: "212 m together." })).toBeInTheDocument();
  });
});
