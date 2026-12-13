// What the app waits for, one thing after another, when it opens and when a Duo does:
// each wait that doesn't depend on the one before is asked together with it. And what
// it asks for when the live connection comes back, so a deploy that brings every phone
// back at once doesn't ask the server for every Duo of every phone.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Services from "@/services";
import { AppProvider } from "@/state/AppProvider";
import { initialAppState, saveAppState } from "@/state/persistence";
import { useApp } from "@/state/useApp";
import { MITS, ownProfile, publicProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";

// The live connection, faked: the test says what the server sends and which Duo is open.
const live = vi.hoisted(() => {
  const listeners = new Set<(event: unknown) => void>();
  return {
    listeners,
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
const SIGNED_IN = { authenticated: true, user: ALICE };
const MEMBER = { lastSeenAt: null, momentsSeenAt: null, muted: false };
const CONVERSATION = { lastSeq: 0, last: null, unread: 0, partnerReadUpTo: null };

/** A response the test lets go of when it chooses. */
function gate() {
  let open: (response: Response) => void = () => undefined;
  const response = new Promise<Response>((resolve) => {
    open = resolve;
  });
  return { response, open };
}

const requested = (fetchMock: ReturnType<typeof stubApi>, route: string) =>
  fetchMock.mock.calls.filter(
    ([url, init]) => `${init?.method ?? "GET"} ${new URL(String(url), "http://localhost").pathname}` === route,
  ).length;

beforeEach(() => {
  window.localStorage.clear();
  live.joined.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("opening the app", () => {
  function Who() {
    const { session, currentUser } = useApp();
    return <p>{session.status === "signedIn" ? `In as ${currentUser?.name ?? "nobody yet"}` : session.status}</p>;
  }
  const open = () =>
    render(
      <AppProvider>
        <Who />
      </AppProvider>,
    );
  /** A device someone has been signed in on: it holds that student's saved state. */
  const returning = () => saveAppState(ALICE.id, initialAppState());

  it("asks for a returning student's profile while the server is still saying who they are", async () => {
    returning();
    const session = gate();
    const fetchMock = stubApi({
      "GET /v1/auth/session": () => session.response,
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [], nextCursor: null }),
    });
    open();
    await waitFor(() => expect(requested(fetchMock, "GET /v1/profile/me")).toBe(1));
    // The session hasn't answered, and the profile is already on its way.
    expect(requested(fetchMock, "GET /v1/auth/session")).toBe(1);
    await act(async () => session.open(jsonResponse(200, SIGNED_IN)));
    expect(await screen.findByText("In as Aarushi Sharma")).toBeInTheDocument();
    // What arrived early is what was used: no second read.
    expect(requested(fetchMock, "GET /v1/profile/me")).toBe(1);
  });

  it("waits for the session on a device nobody has been signed in on: there's no profile to ask for yet", async () => {
    const session = gate();
    const fetchMock = stubApi({
      "GET /v1/auth/session": () => session.response,
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [], nextCursor: null }),
    });
    open();
    await waitFor(() => expect(requested(fetchMock, "GET /v1/auth/session")).toBe(1));
    expect(requested(fetchMock, "GET /v1/profile/me")).toBe(0);
    await act(async () => session.open(jsonResponse(200, SIGNED_IN)));
    expect(await screen.findByText("In as Aarushi Sharma")).toBeInTheDocument();
    expect(requested(fetchMock, "GET /v1/profile/me")).toBe(1);
  });

  it("drops the early profile for someone who isn't signed in any more, and says nothing about it", async () => {
    returning();
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: false }),
      "GET /v1/profile/me": () => problemResponse(401, "unauthenticated"),
    });
    open();
    expect(await screen.findByText("signedOut")).toBeInTheDocument();
  });

  it("reads the profile again, as before, when the early one didn't arrive", async () => {
    returning();
    let tries = 0;
    const fetchMock = stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, SIGNED_IN),
      "GET /v1/profile/me": () => (tries++ === 0 ? problemResponse(503, "service_unavailable") : jsonResponse(200, ownProfile())),
      "GET /v1/matches": () => jsonResponse(200, { items: [], nextCursor: null }),
    });
    open();
    expect(await screen.findByText("In as Aarushi Sharma")).toBeInTheDocument();
    expect(requested(fetchMock, "GET /v1/profile/me")).toBeGreaterThanOrEqual(2);
  });

  it("still says so, as before, when the profile can't be read at all", async () => {
    returning();
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, SIGNED_IN),
      "GET /v1/profile/me": () => problemResponse(503, "service_unavailable"),
    });
    open();
    // Both reads retry a busy server a couple of times before giving up.
    expect(await screen.findByText("unavailable", undefined, { timeout: 6_000 })).toBeInTheDocument();
  });
});

const DUO_A = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const DUO_B = "1c8d3e2f-0a9b-4d7c-9e6f-4b3c2d1e0f9a";
const DUO_C = "2d9e4f30-1b0c-4e8d-8f70-5c4d3e2f1a0b";

function match(id: string) {
  return {
    matchId: id,
    createdAt: "2026-09-24T08:30:00Z",
    version: 1,
    me: MEMBER,
    conversation: CONVERSATION,
    activity: { runs: 0, readyAt: null },
    card: { profile: publicProfile(), signals: [] },
  };
}

describe("reading the matches", () => {
  function Duos() {
    const { duos, refreshMatches } = useApp();
    return (
      <>
        <ul aria-label="Duos">
          {duos.map((duo) => (
            <li key={duo.id}>{`${duo.id.slice(0, 2)} ${duo.status}`}</li>
          ))}
        </ul>
        <button type="button" onClick={() => void refreshMatches()}>
          Read the matches again
        </button>
      </>
    );
  }

  /** Two pages on the first read, then (second read) page one at once and page two when the test lets it. */
  async function openWithTwoPages() {
    const second = { current: gate() };
    let reads = 0;
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, SIGNED_IN),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => {
        reads += 1;
        const later = reads > 2;
        const firstPage = reads % 2 === 1;
        if (firstPage) {
          return jsonResponse(200, { items: later ? [match(DUO_C), match(DUO_A)] : [match(DUO_A)], nextCursor: "p2" });
        }
        return later ? second.current.response : jsonResponse(200, { items: [match(DUO_B)], nextCursor: null });
      },
    });
    render(
      <AppProvider>
        <Duos />
      </AppProvider>,
    );
    await screen.findByText("1c active");
    return second.current;
  }

  it("shows the first page at once, while the last is still being read", async () => {
    const lastPage = await openWithTwoPages();
    fireEvent.click(screen.getByRole("button", { name: "Read the matches again" }));
    // A new match on page one is there, though page two hasn't come.
    expect(await screen.findByText("2d active")).toBeInTheDocument();
    // And the Duo that is on page two is not taken for gone.
    expect(screen.getByText("1c active")).toBeInTheDocument();
    await act(async () => lastPage.open(jsonResponse(200, { items: [match(DUO_B)], nextCursor: null })));
    expect(screen.getByText("1c active")).toBeInTheDocument();
  });

  it("ends a Duo the server no longer has only once every page has been read", async () => {
    const lastPage = await openWithTwoPages();
    fireEvent.click(screen.getByRole("button", { name: "Read the matches again" }));
    await screen.findByText("2d active");
    await act(async () => lastPage.open(jsonResponse(200, { items: [], nextCursor: null })));
    expect(await screen.findByText("1c ended")).toBeInTheDocument();
    expect(screen.getByText("0b active")).toBeInTheDocument();
  });
});

const RUN = "7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** A won Tic-tac-toe, and the moment it left behind. */
const wonRun = {
  id: RUN,
  kind: "tic_tac_toe",
  status: "completed",
  startedBy: "me",
  startedAt: AT,
  updatedAt: AT,
  completedAt: AT,
  ended: false,
  version: 6,
  moment: { id: "m-won", kind: "tic_tac_toe", createdAt: AT },
  mark: "x",
  board: ["me", "me", "me", "them", "them", null, null, null, null],
  moves: [
    { by: "me", at: 0, madeAt: AT },
    { by: "them", at: 3, madeAt: AT },
    { by: "me", at: 1, madeAt: AT },
    { by: "them", at: 4, madeAt: AT },
    { by: "me", at: 2, madeAt: AT },
  ],
  turn: null,
  line: [0, 1, 2],
  winner: "me",
};
const momentItem = {
  id: "m-won",
  kind: "tic_tac_toe",
  sourceKey: RUN,
  runId: RUN,
  createdAt: AT,
};

describe("opening a Duo's history", () => {
  function History() {
    const { duos, loadActivities } = useApp();
    const duo = duos.find((candidate) => candidate.id === DUO_A);
    if (!duo) return <p>No Duo yet</p>;
    return (
      <>
        <button type="button" onClick={() => void loadActivities(DUO_A).catch(() => undefined)}>
          Open the Duo
        </button>
        <p>{`${duo.runs.length} runs, ${duo.moments.length} moments`}</p>
      </>
    );
  }

  function open(momentsRoute: () => Response | Promise<Response>, runsRoute: () => Response | Promise<Response>) {
    const fetchMock = stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, SIGNED_IN),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [match(DUO_A)], nextCursor: null }),
      [`GET /v1/duos/${DUO_A}/activity-runs`]: runsRoute,
      [`GET /v1/duos/${DUO_A}/moments`]: momentsRoute,
    });
    render(
      <AppProvider>
        <History />
      </AppProvider>,
    );
    return fetchMock;
  }

  it("asks for the runs and the moments together, and puts the runs in first", async () => {
    const runs = gate();
    const moments = gate();
    const fetchMock = open(() => moments.response, () => runs.response);
    fireEvent.click(await screen.findByRole("button", { name: "Open the Duo" }));
    // Both are on their way before either has come.
    await waitFor(() => expect(requested(fetchMock, `GET /v1/duos/${DUO_A}/moments`)).toBe(1));
    expect(requested(fetchMock, `GET /v1/duos/${DUO_A}/activity-runs`)).toBe(1);

    // The moments come first, but a moment is worded from its run: it waits for it.
    await act(async () => moments.open(jsonResponse(200, { items: [momentItem], nextBefore: null, nextBeforeId: null })));
    expect(screen.getByText("0 runs, 0 moments")).toBeInTheDocument();
    await act(async () => runs.open(jsonResponse(200, { items: [wonRun] })));
    expect(await screen.findByText("1 runs, 1 moments")).toBeInTheDocument();
  });

  it("keeps the runs when the moments can't be read", async () => {
    open(
      () => problemResponse(503, "service_unavailable"),
      () => jsonResponse(200, { items: [wonRun] }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Open the Duo" }));
    await waitFor(() => expect(screen.getByText(/^1 runs/)).toBeInTheDocument());
  });
});

describe("when the live connection comes back", () => {
  function Opened() {
    const { duos, loadActivities } = useApp();
    if (duos.length < 2) return <p>Waiting for the Duos</p>;
    return (
      <>
        {[DUO_A, DUO_B].map((id) => (
          <button key={id} type="button" onClick={() => void loadActivities(id).catch(() => undefined)}>
            {`Open ${id.slice(0, 2)}`}
          </button>
        ))}
      </>
    );
  }

  const snapshot = (id: string) => ({
    id,
    createdAt: "2026-09-24T08:30:00Z",
    version: 1,
    partner: { profile: publicProfile(), signals: [] },
    me: MEMBER,
    conversation: CONVERSATION,
    activity: { runs: 0, readyAt: null },
    savedPlanRunId: null,
    games: {},
  });

  /** Two Duos, both opened once, the app connected, and then connected again. */
  async function reconnect() {
    const routes: Record<string, () => Response> = {
      "GET /v1/auth/session": () => jsonResponse(200, SIGNED_IN),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [match(DUO_A), match(DUO_B)], nextCursor: null }),
    };
    for (const id of [DUO_A, DUO_B]) {
      routes[`GET /v1/duos/${id}`] = () => jsonResponse(200, snapshot(id));
      routes[`GET /v1/duos/${id}/activity-runs`] = () => jsonResponse(200, { items: [] });
      routes[`GET /v1/duos/${id}/moments`] = () => jsonResponse(200, { items: [], nextBefore: null, nextBeforeId: null });
    }
    const fetchMock = stubApi(routes);
    render(
      <AppProvider>
        <Opened />
      </AppProvider>,
    );
    for (const id of [DUO_A, DUO_B]) fireEvent.click(await screen.findByRole("button", { name: `Open ${id.slice(0, 2)}` }));
    await waitFor(() => expect(requested(fetchMock, `GET /v1/duos/${DUO_B}/activity-runs`)).toBe(1));
    expect(requested(fetchMock, `GET /v1/duos/${DUO_A}/activity-runs`)).toBe(1);
    act(() => live.send({ type: "ready" }));
    // A was on screen when the connection dropped; B had been opened before and left.
    live.joined.add(DUO_A);
    return fetchMock;
  }

  it("reads the Duo on screen again at once, and every other Duo only when it is opened", async () => {
    const fetchMock = await reconnect();
    act(() => live.send({ type: "ready" }));
    await waitFor(() => expect(requested(fetchMock, `GET /v1/duos/${DUO_A}/activity-runs`)).toBe(2));
    expect(requested(fetchMock, `GET /v1/duos/${DUO_A}`)).toBe(1);
    // The list is read again for both, but nothing inside B.
    await waitFor(() => expect(requested(fetchMock, "GET /v1/matches")).toBe(2));
    expect(requested(fetchMock, `GET /v1/duos/${DUO_B}/activity-runs`)).toBe(1);
    expect(requested(fetchMock, `GET /v1/duos/${DUO_B}/moments`)).toBe(1);
    expect(requested(fetchMock, `GET /v1/duos/${DUO_B}`)).toBe(0);

    // Opening B reads it, as it always does.
    fireEvent.click(screen.getByRole("button", { name: `Open ${DUO_B.slice(0, 2)}` }));
    await waitFor(() => expect(requested(fetchMock, `GET /v1/duos/${DUO_B}/activity-runs`)).toBe(2));
  });

  it("reads nothing but the list when no Duo is open", async () => {
    const fetchMock = await reconnect();
    live.joined.clear();
    act(() => live.send({ type: "ready" }));
    await waitFor(() => expect(requested(fetchMock, "GET /v1/matches")).toBe(2));
    expect(requested(fetchMock, `GET /v1/duos/${DUO_A}/activity-runs`)).toBe(1);
    expect(requested(fetchMock, `GET /v1/duos/${DUO_B}/activity-runs`)).toBe(1);
  });
});
