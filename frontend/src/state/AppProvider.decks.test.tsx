// What a finished This or That, Would You Rather, Who's More Likely or Never Have
// I Ever says is worded from its game's question deck. The deck is fetched the
// first time it's needed, so a run is merged into its Duo only once the deck is
// in: nothing is worded from a card it hasn't got, and nothing shows an id.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Decks from "@/data/decks";
import type * as Services from "@/services";
import { AppProvider } from "@/state/AppProvider";
import { useApp } from "@/state/useApp";
import { MITS, ownProfile, publicProfile } from "@/test/fixtures";
import { jsonResponse, stubApi } from "@/test/http";

const live = vi.hoisted(() => {
  const listeners = new Set<(event: unknown) => void>();
  return {
    listeners,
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
    isJoined: () => false,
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

// The decks, held back until the test lets them arrive (they're loaded for every
// test file by the setup, so this is how a test sees the app before they are).
const decks = vi.hoisted(() => ({
  arrived: true,
  waiting: [] as { resolve: () => void; reject: (error: Error) => void }[],
}));
vi.mock("@/data/decks", async (importOriginal) => {
  const real = await importOriginal<typeof Decks>();
  return {
    ...real,
    wordsReady: (activity: string) => decks.arrived || real.deckOf(activity) === null,
    loadedDeck: ((kind: Decks.DeckKind) => (decks.arrived ? real.loadedDeck(kind) : undefined)) as typeof real.loadedDeck,
    loadDecks: (activities: Iterable<string>) => {
      if (decks.arrived || ![...activities].some((activity) => real.deckOf(activity) !== null)) return null;
      return new Promise<void>((resolve, reject) => decks.waiting.push({ resolve, reject }));
    },
  };
});
const arrive = async () => {
  decks.arrived = true;
  await act(async () => {
    for (const waiting of decks.waiting.splice(0)) waiting.resolve();
  });
};
/** The decks can't be fetched (offline); they are in later, when the phone is back. */
const fail = async () => {
  await act(async () => {
    for (const waiting of decks.waiting.splice(0)) waiting.reject(new Error("offline"));
  });
};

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
const WORDS = "You both picked morning coffee.";

/** A This or That hand as the server sends it: under way (version 4), or finished (5). */
function hand(finished: boolean) {
  const cards = [
    { questionId: "tt-calls", mine: 0, theirs: 1, mineFlag: false, theirsFlag: false },
    { questionId: "tt-chai", mine: 1, theirs: 1, mineFlag: false, theirsFlag: false },
  ];
  return {
    id: RUN,
    kind: "this_or_that",
    status: finished ? "completed" : "inProgress",
    startedBy: "me",
    startedAt: AT,
    updatedAt: AT,
    completedAt: finished ? AT : null,
    ended: false,
    version: finished ? 5 : 4,
    moment: finished ? { id: "m-hand", kind: "this_or_that", createdAt: AT } : null,
    questionIds: cards.map((card) => card.questionId),
    hand: true,
    rounds: finished ? cards : [],
    sealed: [],
    partnerAnswered: [],
    partnerProgress: finished ? 2 : 1,
  };
}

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
    [`GET /v1/duos/${DUO}`]: () =>
      jsonResponse(200, {
        id: DUO,
        createdAt: "2026-09-24T08:30:00Z",
        version: 2,
        partner: { profile: publicProfile(), signals: [] },
        me: MEMBER,
        conversation: CONVERSATION,
        activity: { runs: 1, readyAt: null },
        savedPlanRunId: null,
        games: {},
      }),
    [`GET /v1/duos/${DUO}/activity-runs`]: () => jsonResponse(200, { items: [hand(true)] }),
    [`GET /v1/duos/${DUO}/moments`]: () =>
      jsonResponse(200, {
        items: [{ id: "m-hand", kind: "this_or_that", sourceKey: `run:${RUN}`, runId: RUN, createdAt: AT }],
        nextBefore: null,
        nextBeforeId: null,
      }),
  });
}

function DuoScreen() {
  const { duos, syncDuo, loadActivities } = useApp();
  const duo = duos.find((candidate) => candidate.id === DUO);
  if (!duo) return <p>No Duo yet</p>;
  return (
    <>
      <p>{`${duo.runs.length} games here`}</p>
      <button type="button" onClick={() => void syncDuo(DUO)}>
        Open the Duo
      </button>
      <button type="button" onClick={() => void loadActivities(DUO).catch(() => undefined)}>
        Load the games
      </button>
      <ul aria-label="Moments">
        {duo.moments.map((moment) => (
          <li key={moment.id}>{moment.title}</li>
        ))}
      </ul>
      <p>{duo.starter ? `Opener: ${duo.starter.text}` : "No opener"}</p>
    </>
  );
}

const event = (type: string, run: unknown) => ({ type, duoId: DUO, run, at: AT });

beforeEach(() => {
  window.localStorage.clear();
  decks.arrived = false;
  decks.waiting.length = 0;
  stub();
});
afterEach(() => {
  decks.arrived = true;
  vi.unstubAllGlobals();
});

async function openDuo() {
  render(
    <AppProvider>
      <DuoScreen />
    </AppProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Open the Duo" }));
  await screen.findByText("0 games here");
}

describe("opening a Duo whose games finished", () => {
  it("shows its games at once, and words their moments when their decks arrive", async () => {
    await openDuo();
    fireEvent.click(screen.getByRole("button", { name: "Load the games" }));
    // The games are here without waiting for the questions' words, which a slow
    // connection (or a request that stalls) would hold up.
    expect(await screen.findByText("1 games here")).toBeInTheDocument();
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
    expect(screen.queryByText(/tt-/)).not.toBeInTheDocument();

    await arrive();
    expect(await screen.findByText(WORDS)).toBeInTheDocument();
    expect(screen.getByText("1 games here")).toBeInTheDocument();
    expect(screen.queryByText(/tt-/)).not.toBeInTheDocument();
  });

  it("keeps its games, unworded, when a deck can't be fetched, and words them the next time it opens", async () => {
    await openDuo();
    fireEvent.click(screen.getByRole("button", { name: "Load the games" }));
    expect(await screen.findByText("1 games here")).toBeInTheDocument();
    await fail();
    expect(screen.getByText("1 games here")).toBeInTheDocument();
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();

    decks.arrived = true; // back online
    fireEvent.click(screen.getByRole("button", { name: "Load the games" }));
    expect(await screen.findByText(WORDS)).toBeInTheDocument();
  });

  it("doesn't wait for a deck when no finished game needs one", async () => {
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: ALICE }),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [], nextCursor: null }),
    });
    const waiting = await import("@/data/decks").then(({ loadDecks }) => loadDecks(["tic_tac_toe", "our_questions"]));
    expect(waiting).toBeNull();
  });
});

describe("a game that finishes while the app is open", () => {
  it("is merged once its deck is in, with its moment and its opener, as it would have been", async () => {
    await openDuo();
    // Under way: nothing to word, so it's here at once.
    act(() => live.send(event("activity:updated", hand(false))));
    expect(await screen.findByText("1 games here")).toBeInTheDocument();

    // Finished before the deck has arrived: held.
    act(() => live.send(event("activity:completed", hand(true))));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
    expect(screen.getByText("No opener")).toBeInTheDocument();

    await arrive();
    expect(await screen.findByText(WORDS)).toBeInTheDocument();
    expect(screen.getByText("Opener: Black, or with milk and sugar?")).toBeInTheDocument();
  });

  it("is not taken as seen when its deck can't be fetched: it keeps its opener for the next time it is read", async () => {
    await openDuo();
    act(() => live.send(event("activity:updated", hand(false))));
    expect(await screen.findByText("1 games here")).toBeInTheDocument();

    act(() => live.send(event("activity:completed", hand(true))));
    await fail();
    expect(screen.queryByText(WORDS)).not.toBeInTheDocument();
    expect(screen.getByText("No opener")).toBeInTheDocument();

    // The phone is back, and the Duo is read again: the finish is seen now, with its opener.
    decks.arrived = true;
    fireEvent.click(screen.getByRole("button", { name: "Load the games" }));
    expect(await screen.findByText(WORDS)).toBeInTheDocument();
    expect(screen.getByText("Opener: Black, or with milk and sugar?")).toBeInTheDocument();
  });
});
