import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameRow } from "@/components/duo/games/GameRow";
import { ACTIVITIES } from "@/config/activities";
import { UNKNOWN_PRESENCE, afterDarkOn } from "@/lib/duo";
import type * as Services from "@/services";
import { profileCache } from "@/services";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { MITS, ownProfile, publicProfile } from "@/test/fixtures";
import { jsonResponse, stubApi } from "@/test/http";

// The live connection, faked: the test says what the server sends.
const live = vi.hoisted(() => {
  const listeners = new Set<(event: unknown) => void>();
  return {
    listeners,
    /** The Duos this phone has open (it joins a Duo's live room while it's on screen). */
    joined: new Set<string>(),
    send(event: unknown) {
      for (const listener of [...listeners]) listener(event);
    },
  };
});
vi.mock("@/services", async (importOriginal) => {
  const real = await importOriginal<typeof Services>();
  const realtime = {
    status: "idle",
    onStatus: () => () => undefined,
    on: (listener: (event: unknown) => void) => {
      live.listeners.add(listener);
      return () => live.listeners.delete(listener);
    },
    start: () => undefined,
    stop: () => undefined,
    wake: () => undefined,
    setVisible: () => undefined,
    joinDuo: () => undefined,
    isJoined: (duoId: string) => live.joined.has(duoId),
    leaveDuo: () => undefined,
    enterRoom: () => undefined,
    leaveRoom: () => undefined,
    typing: () => undefined,
    stopTyping: () => undefined,
    movieReaction: () => undefined,
    mediaCommand: () => false,
  };
  return { ...real, realtime };
});

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const RUN = "7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const AT = "2026-11-21T18:00:00Z";
const ALICE = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
  idVerified: true,
  profileComplete: true,
};
const MEMBER = { lastSeenAt: null, momentsSeenAt: null, muted: false };
const CONVERSATION = { lastSeq: 0, last: null, unread: 0, partnerReadUpTo: null };

/** A Tic-tac-toe run as the server sends it: four moves in, or won with a line across the top. */
function ttt(over: Record<string, unknown> = {}) {
  return {
    id: RUN,
    kind: "tic_tac_toe",
    status: "inProgress",
    startedBy: "me",
    startedAt: AT,
    updatedAt: AT,
    completedAt: null,
    ended: false,
    version: 4,
    moment: null,
    mark: "x",
    board: ["me", "me", null, "them", "them", null, null, null, null],
    moves: [
      { by: "me", at: 0, madeAt: AT },
      { by: "them", at: 3, madeAt: AT },
      { by: "me", at: 1, madeAt: AT },
      { by: "them", at: 4, madeAt: AT },
    ],
    turn: "me",
    line: null,
    winner: null,
    ...over,
  };
}
const won = (over: Record<string, unknown> = {}) =>
  ttt({
    status: "completed",
    completedAt: AT,
    version: 6,
    board: ["me", "me", "me", "them", "them", null, null, null, null],
    moves: [...ttt().moves, { by: "me", at: 2, madeAt: AT }],
    turn: null,
    line: [0, 1, 2],
    winner: "me",
    ...over,
  });

/** The Duo as the server has it; `played` Tic-tac-toe games so far. */
function snapshot(played: number) {
  return {
    id: DUO,
    createdAt: "2026-09-24T08:30:00Z",
    version: 2,
    partner: { profile: publicProfile(), signals: [] },
    me: MEMBER,
    conversation: CONVERSATION,
    activity: { runs: 1, readyAt: null },
    savedPlanRunId: null,
    games:
      played === 0
        ? {}
        : {
            tic_tac_toe: {
              played,
              last: { winner: "me", summary: null, score: null, at: AT },
            },
          },
  };
}

let played = 0;
let answered: unknown = won();

function stub() {
  return stubApi({
    "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: ALICE }),
    "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
    "GET /v1/matches": () =>
      jsonResponse(200, {
        items: [
          {
            matchId: DUO,
            createdAt: "2026-09-24T08:30:00Z",
            version: 1,
            me: MEMBER,
            conversation: CONVERSATION,
            activity: { runs: 1, readyAt: null },
            card: { profile: publicProfile(), signals: [] },
          },
        ],
        nextCursor: null,
      }),
    [`GET /v1/duos/${DUO}`]: () => jsonResponse(200, snapshot(played)),
    [`POST /v1/duos/${DUO}/activity-runs/${RUN}/answers`]: () => jsonResponse(201, answered),
    [`GET /v1/duos/${DUO}/activity-runs/${RUN}`]: () => jsonResponse(200, answered),
  });
}

/** The Games row for Tic-tac-toe, and a move sent the way the game sends it. */
function GamesScreen() {
  const { duos, answerActivity, refreshActivity, syncDuo } = useApp();
  const duo = duos.find((candidate) => candidate.id === DUO);
  if (!duo) return <p>No Duo yet</p>;
  return (
    <>
      <GameRow kind="tic_tac_toe" duo={duo} partnerName="Kabir" presence={UNKNOWN_PRESENCE} onOpen={() => undefined} />
      <button
        type="button"
        onClick={() => {
          answerActivity(DUO, RUN, "m5", { type: "move", at: 2 }, "command-1").catch(() => undefined);
        }}
      >
        Move
      </button>
      <button type="button" onClick={() => void refreshActivity(DUO, RUN).catch(() => undefined)}>
        Read the game again
      </button>
      <button type="button" onClick={() => void syncDuo(DUO)}>
        Open the Duo
      </button>
      <ul aria-label="Moments">
        {duo.moments.map((moment) => (
          <li key={moment.id}>{moment.title}</li>
        ))}
      </ul>
    </>
  );
}

const snapshotReads = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => (init?.method ?? "GET") === "GET" && new URL(String(url), "http://localhost").pathname === `/v1/duos/${DUO}`,
  ).length;

const event = (type: string, run: unknown) => ({ type, duoId: DUO, run, at: AT });

async function openGames() {
  const fetchMock = stub();
  render(
    <AppProvider>
      <GamesScreen />
    </AppProvider>,
  );
  await screen.findByRole("button", { name: "Move" });
  // The game in progress, as the live connection showed it.
  act(() => live.send(event("activity:updated", ttt())));
  return fetchMock;
}

beforeEach(() => {
  window.localStorage.clear();
  played = 0;
  answered = won();
  live.joined.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("the games summary after a game finishes", () => {
  it("reads it once from the server, and the Games row moves to Played once", async () => {
    const fetchMock = await openGames();
    expect(screen.getByText(ACTIVITIES.tic_tac_toe.tagline)).toBeInTheDocument();
    expect(snapshotReads(fetchMock)).toBe(0);

    played = 1;
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    expect(await screen.findByText(/^Played once/)).toBeInTheDocument();
    expect(snapshotReads(fetchMock)).toBe(1);

    // The same finish, live, after the response: nothing new to read.
    act(() => live.send(event("activity:completed", won())));
    await act(async () => {
      await Promise.resolve();
    });
    expect(snapshotReads(fetchMock)).toBe(1);
  });

  it("reads one game again without starting one, and takes its finish like any other copy", async () => {
    const fetchMock = await openGames();
    played = 1;
    fireEvent.click(screen.getByRole("button", { name: "Read the game again" }));
    expect(await screen.findByText(/^Played once/)).toBeInTheDocument();
    const calls = fetchMock.mock.calls.map(
      ([url, init]) => `${init?.method ?? "GET"} ${new URL(String(url), "http://localhost").pathname}`,
    );
    expect(calls.filter((call) => call.includes("/activity-runs"))).toEqual([
      `GET /v1/duos/${DUO}/activity-runs/${RUN}`,
    ]);
    expect(snapshotReads(fetchMock)).toBe(1);
  });

  it("reads it when the finish arrives live first, and not again for the response", async () => {
    const fetchMock = await openGames();
    played = 1;
    act(() => live.send(event("activity:revealed", won())));
    expect(await screen.findByText(/^Played once/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true));
    await act(async () => {
      await Promise.resolve();
    });
    expect(snapshotReads(fetchMock)).toBe(1);
  });

  it("doesn't read it for a game that was ended: an ended game isn't played", async () => {
    const fetchMock = await openGames();
    act(() => live.send(event("activity:completed", ttt({ status: "completed", ended: true, version: 5 }))));
    await act(async () => {
      await Promise.resolve();
    });
    expect(snapshotReads(fetchMock)).toBe(0);
    expect(screen.getByText(ACTIVITIES.tic_tac_toe.tagline)).toBeInTheDocument();
  });

  it("ignores a live run of a kind this build doesn't know", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const fetchMock = await openGames();
    expect(() =>
      act(() => live.send(event("activity:completed", { ...won(), id: "run-new", kind: "not_a_real_game" }))),
    ).not.toThrow();
    expect(screen.getByText(ACTIVITIES.tic_tac_toe.tagline)).toBeInTheDocument();
    expect(snapshotReads(fetchMock)).toBe(0);
    warn.mockRestore();
  });
});

describe("After dark across a reconnect", () => {
  /** What this phone shows of After dark, and the two ways a Duo is read. */
  function AfterDarkScreen() {
    const { duos, syncDuo, loadActivities } = useApp();
    const duo = duos.find((candidate) => candidate.id === DUO);
    if (!duo) return <p>No Duo yet</p>;
    return (
      <>
        <p>{afterDarkOn(duo) ? "After dark is on" : "After dark is off"}</p>
        <button type="button" onClick={() => void syncDuo(DUO)}>
          Open the Duo
        </button>
        <button type="button" onClick={() => void loadActivities(DUO).catch(() => undefined)}>
          Load the games
        </button>
      </>
    );
  }

  it("re-reads both switches, so one switched off while this phone was away hides the shelf", async () => {
    let theirs = true;
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: ALICE }),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () =>
        jsonResponse(200, {
          items: [
            {
              matchId: DUO,
              createdAt: "2026-09-24T08:30:00Z",
              version: 1,
              me: MEMBER,
              conversation: CONVERSATION,
              activity: { runs: 1, readyAt: null },
              card: { profile: publicProfile(), signals: [] },
            },
          ],
          nextCursor: null,
        }),
      [`GET /v1/duos/${DUO}`]: () => jsonResponse(200, { ...snapshot(0), afterDark: { mine: true, theirs } }),
      [`GET /v1/duos/${DUO}/activity-runs`]: () => jsonResponse(200, { items: [] }),
      [`GET /v1/duos/${DUO}/moments`]: () => jsonResponse(200, { items: [], nextCursor: null }),
    });
    render(
      <AppProvider>
        <AfterDarkScreen />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open the Duo" }));
    live.joined.add(DUO); // on screen, as DuoLayout has it
    expect(await screen.findByText("After dark is on")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Load the games" }));
    await act(async () => {
      await Promise.resolve();
    });

    // The first ready is the first connection; Kavya switches off while this phone is away.
    act(() => live.send({ type: "ready" }));
    theirs = false;
    act(() => live.send({ type: "ready" }));
    expect(await screen.findByText("After dark is off")).toBeInTheDocument();
  });
});

describe("words that start with the other person's name", () => {
  it("wait for their profile, rather than read \"them took it\"", async () => {
    await openGames();
    played = 1;
    // A live finish before this session knows who the other person is.
    profileCache.clear();
    const lost = won({
      board: ["them", "them", "them", "me", "me", null, null, null, null],
      winner: "them",
      moment: { id: "m-ttt", kind: "tic_tac_toe", createdAt: AT },
    });
    act(() => live.send(event("activity:completed", lost)));
    await screen.findByText(/^Played once/);
    expect(within(screen.getByRole("list", { name: "Moments" })).queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByText(/took it/)).not.toBeInTheDocument();

    // The Duo's snapshot brings their profile: the moment is worded with their name.
    fireEvent.click(screen.getByRole("button", { name: "Open the Duo" }));
    expect(await screen.findByText("Kabir took it, three in a line")).toBeInTheDocument();
    expect(screen.queryByText(/^them /)).not.toBeInTheDocument();
  });
});
