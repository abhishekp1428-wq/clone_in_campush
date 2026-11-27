import { describe, expect, it } from "vitest";
import { newDuo } from "@/state/duo/model";
import type {
  BookCricketRun,
  ActivityKind,
  Duo,
  DuoActivityRun,
  DuoInvitation,
  DuoPresence,
  DotsAndBoxesRun,
  DropFourRun,
  DuoRoomId,
  OurQuestionsRun,
  Participant,
  PetalsRun,
  ProfileId,
  RoughSketchRun,
  TicTacToeRun,
  SharedMoment,
  StonePaperScissorsRun,
  TurnMove,
} from "@/types";
import {
  andYouSince,
  duoAttention,
  duoSummary,
  invitedToGame,
  momentPlace,
  roomInvite,
  sentInvitationLine,
  yourMoves,
} from "./duo";
import { formatShortDate } from "./date";

const NOW = 10 * 60_000;
const base = { startedBy: "me", startedAt: 1, updatedAt: 1, completedAt: null, ended: false, version: 1, moment: null } as const;
const spsRun = (id: string, over: Partial<StonePaperScissorsRun> = {}): StonePaperScissorsRun => ({
  ...base, id, kind: "stone_paper_scissors", status: "inProgress", rounds: [], score: { mine: 0, theirs: 0 },
  sealed: null, partnerThrew: false, winner: null, ...over,
});
const cricket = (id: string, over: Partial<BookCricketRun> = {}): BookCricketRun => ({
  ...base, id, kind: "book_cricket", status: "inProgress", batting: "them", innings: [], target: null, winner: null, ...over,
});
const sealed = (id: string, over: Partial<OurQuestionsRun> = {}): OurQuestionsRun => ({
  ...base, id, kind: "our_questions", status: "inProgress", questionId: "q", mine: null, theirs: null,
  partnerAnswered: false, ...over,
});
const invite = (over: Partial<DuoInvitation> = {}): DuoInvitation => ({
  id: "inv1", from: "them", room: "games", activity: "book_cricket", createdAt: NOW - 4 * 60_000,
  status: "pending", respondedAt: null, expiresAt: NOW + 1e6, ...over,
});
const duo = (runs: DuoActivityRun[] = [], invitations: DuoInvitation[] = []): Duo =>
  ({ runs, invitations, games: {} }) as unknown as Duo;

type TurnOverrides = {
  status?: DuoActivityRun["status"];
  startedBy?: Participant;
  turn?: Participant | null;
  moves?: TurnMove[];
  pattern?: (string | null)[] | null;
  hasDrawing?: boolean;
};

function turnRun(kind: ActivityKind, over: TurnOverrides = {}): DuoActivityRun {
  const runBase = {
    ...base,
    id: `run-${kind}`,
    status: over.status ?? "inProgress",
    startedBy: over.startedBy ?? "me",
    startedAt: 1,
    updatedAt: 1,
    completedAt: over.status === "completed" ? 2 : null,
    ended: false,
    version: 1,
    moment: null,
  };
  const turn = over.turn === undefined ? "me" : over.turn;
  const moves = over.moves ?? [];
  if (kind === "tic_tac_toe") {
    return { ...runBase, kind, mark: "x", board: Array<Participant | null>(9).fill(null), moves, turn, line: null, winner: null } satisfies TicTacToeRun;
  }
  if (kind === "dots_and_boxes") {
    return {
      ...runBase,
      kind,
      lines: Array<Participant | null>(40).fill(null),
      boxes: Array<Participant | null>(16).fill(null),
      moves: moves.map((move) => ({ ...move, closed: [] })),
      turn,
      score: { mine: 0, theirs: 0 },
      winner: null,
    } satisfies DotsAndBoxesRun;
  }
  if (kind === "drop_four") {
    return { ...runBase, kind, columns: Array.from({ length: 7 }, () => []), moves, turn, line: null, winner: null } satisfies DropFourRun;
  }
  if (kind === "petals") {
    return {
      ...runBase,
      kind,
      setter: "me",
      offers: null,
      word: null,
      hint: null,
      pattern: over.pattern ?? null,
      guesses: [],
      wrong: 0,
      turn,
      winner: null,
    } satisfies PetalsRun;
  }
  if (kind === "rough_sketch") {
    return {
      ...runBase,
      kind,
      drawer: "me",
      word: null,
      hasDrawing: over.hasDrawing ?? false,
      strokes: null,
      guesses: [],
      turn,
      guessed: null,
    } satisfies RoughSketchRun;
  }
  throw new Error(`Not a turn game: ${kind}`);
}

describe("yourMoves", () => {
  it("shows a turn game only when the AD-14 move is owed", () => {
    const names: Readonly<Record<string, string>> = {
      tic_tac_toe: "Tic-tac-toe",
      dots_and_boxes: "Dots & Boxes",
      drop_four: "Drop Four",
      petals: "Petals",
      rough_sketch: "Rough Sketch",
    };
    const kinds: ActivityKind[] = [
      "tic_tac_toe",
      "dots_and_boxes",
      "drop_four",
      "petals",
      "rough_sketch",
    ];
    const move: TurnMove = { by: "me", at: 4, madeAt: 10 };
    for (const kind of kinds) {
      const acted =
        kind === "petals"
          ? { pattern: ["P"] }
          : kind === "rough_sketch"
            ? { hasDrawing: true }
            : { moves: [move] };
      const expectedTurn = {
        kind: "turn",
        title: `Your turn in ${names[kind]}`,
        detail: "",
        room: "games",
        activity: kind,
      };
      expect(yourMoves(duo([turnRun(kind, { turn: "me", ...acted })]), "Kavya", NOW)).toEqual([
        expectedTurn,
      ]);
      expect(
        yourMoves(duo([turnRun(kind, { turn: "me", startedBy: "them" })]), "Kavya", NOW),
      ).toEqual([expectedTurn]);
      expect(
        yourMoves(duo([turnRun(kind, { turn: "me", startedBy: "me" })]), "Kavya", NOW),
      ).toEqual([
        {
          kind: "resume",
          title: `${names[kind]} \u00b7 in progress`,
          detail: "",
          room: "games",
          activity: kind,
        },
      ]);
      expect(
        yourMoves(
          duo([turnRun(kind, { status: "waitingForPartner", turn: "them" })]),
          "Kavya",
          NOW,
        ),
      ).toEqual([]);
      expect(
        yourMoves(duo([turnRun(kind, { status: "completed", turn: null })]), "Kavya", NOW),
      ).toEqual([]);
    }
  });

  it("is empty when nothing is waiting", () => {
    expect(yourMoves(duo(), "Kavya", NOW)).toEqual([]);
  });
  it("leads with an incoming invitation", () => {
    const [first] = yourMoves(duo([spsRun("a", { partnerThrew: true })], [invite()]), "Kavya", NOW);
    expect(first).toEqual({
      kind: "invitation",
      title: "Kavya invited you to Book Cricket.",
      detail: "4m ago · waiting in the game",
      room: "games",
      activity: "book_cricket",
      invitationId: "inv1",
    });
  });
  it("names the room when the invitation has no game", () => {
    const [first] = yourMoves(duo([], [invite({ room: "music", activity: null })]), "Kavya", NOW);
    expect(first?.title).toBe("Kavya invited you to the Music Room.");
    expect(first?.activity).toBeNull();
  });
  it("ignores invitations the viewer sent", () => {
    expect(yourMoves(duo([], [invite({ from: "me" })]), "Kavya", NOW)).toEqual([]);
  });
  it("lists a turn game where the other person has moved", () => {
    expect(yourMoves(duo([spsRun("a", { partnerThrew: true })]), "Kavya", NOW)).toEqual([
      { kind: "turn", title: "Your turn in Stone Paper Scissors", detail: "", room: "games", activity: "stone_paper_scissors" },
    ]);
  });
  it("lists a sealed game the other person answered as owed", () => {
    expect(yourMoves(duo([sealed("a", { partnerAnswered: true })]), "Kavya", NOW)).toEqual([
      { kind: "owed", title: "Kavya answered tonight's question", detail: "Answer to see theirs", room: "questions", activity: "our_questions" },
    ]);
  });
  it("words each sealed game in its own way", () => {
    const cases: [DuoActivityRun, string, string][] = [
      [{ ...sealed("a", { partnerAnswered: true }), kind: "campus_memory" } as DuoActivityRun, "Kavya shared a campus memory", "Write yours to see it"],
      [{ ...sealed("a", { partnerAnswered: true }), kind: "first_hangout", saved: false } as unknown as DuoActivityRun, "Kavya made their hangout picks", "Pick yours to see where you meet"],
      [{ ...sealed("a", { partnerAnswered: true }), kind: "campus_bingo" } as unknown as DuoActivityRun, "Kavya marked their Campus Bingo", "Mark yours to compare"],
      [{ ...sealed("a", { partnerAnswered: true }), kind: "song_swap" } as unknown as DuoActivityRun, "Kavya picked a song for you", "Pick one for them to swap"],
    ];
    for (const [run, title, detail] of cases) {
      const [move] = yourMoves(duo([run]), "Kavya", NOW);
      expect(move).toMatchObject({ kind: "owed", title, detail, activity: run.kind });
    }
  });
  it("says where a room-only invitation waits, and never 'Just now ago'", () => {
    const [room] = yourMoves(duo([], [invite({ room: "music", activity: null })]), "Kavya", NOW);
    expect(room?.detail).toBe("4m ago · waiting in the Music Room");
    const [fresh] = yourMoves(duo([], [invite({ createdAt: NOW })]), "Kavya", NOW);
    expect(fresh?.detail).toBe("Just now · waiting in the game");
  });
  it("lists the viewer's own in-progress runs as resume", () => {
    expect(yourMoves(duo([cricket("c")]), "Kavya", NOW)).toEqual([
      { kind: "resume", title: "Book Cricket · in progress", detail: "", room: "games", activity: "book_cricket" },
    ]);
  });
  it("orders invitation, then partner-moved, then resume, and caps at 3", () => {
    const runs = [cricket("c"), spsRun("a", { partnerThrew: true }), sealed("b", { partnerAnswered: true })];
    expect(yourMoves(duo(runs, [invite()]), "Kavya", NOW).map((m) => m.kind)).toEqual(["invitation", "turn", "owed"]);
    expect(yourMoves(duo(runs), "Kavya", NOW).map((m) => m.kind)).toEqual(["turn", "owed", "resume"]);
  });
  it("lists a game you've both answered, waiting to be revealed, in each game's own words", () => {
    // What Matches badges as "Kavya answered": the Duo home says it too.
    const ready = (kind: DuoActivityRun["kind"]) =>
      ({ ...sealed("r", { partnerAnswered: true }), kind, status: "readyToReveal" }) as unknown as DuoActivityRun;
    const cases: [DuoActivityRun["kind"], string, string, DuoRoomId][] = [
      ["song_swap", "Kavya picked a song for you too", "Reveal both songs together", "music"],
      ["first_hangout", "Kavya made their hangout picks too", "Reveal them to see where you meet", "hangout"],
      ["campus_bingo", "Kavya marked their Campus Bingo too", "Reveal both cards to compare", "campus"],
      ["campus_memory", "Kavya shared a campus memory too", "Reveal both memories together", "campus"],
      ["our_questions", "Kavya answered tonight's question too", "Reveal both answers together", "questions"],
    ];
    for (const [kind, title, detail, room] of cases) {
      expect(yourMoves(duo([ready(kind)]), "Kavya", NOW)).toEqual([{ kind: "reveal", title, detail, room, activity: kind }]);
    }
  });
  it("puts a reveal with the games the other person has moved in, by when it happened", () => {
    const reveal = { ...sealed("r"), kind: "song_swap", status: "readyToReveal", updatedAt: 5 } as unknown as DuoActivityRun;
    const runs = [cricket("c"), spsRun("a", { partnerThrew: true, updatedAt: 3 }), reveal];
    expect(yourMoves(duo(runs), "Kavya", NOW).map((m) => m.kind)).toEqual(["reveal", "turn", "resume"]);
    expect(yourMoves(duo(runs, [invite()]), "Kavya", NOW).map((m) => m.kind)).toEqual(["invitation", "reveal", "turn"]);
  });
  it("skips runs that are not in progress", () => {
    const d = duo([spsRun("a", { status: "waitingForPartner", partnerThrew: true }), spsRun("b", { status: "completed" })]);
    expect(yourMoves(d, "Kavya", NOW)).toEqual([]);
  });
});

describe("sentInvitationLine", () => {
  const mine = (over: Partial<DuoInvitation> = {}) => invite({ from: "me", room: "music", activity: null, ...over });
  it("is nothing without an invitation", () => {
    expect(sentInvitationLine(null, "Kavya", NOW)).toBeNull();
  });
  it("says it's sent, then that it's waiting on them once they've seen it", () => {
    expect(sentInvitationLine(mine({ status: "sent" }), "Kavya", NOW)).toEqual({ text: "Invitation to the Music Room sent", joined: false });
    expect(sentInvitationLine(mine({ status: "pending" }), "Kavya", NOW)).toEqual({ text: "Waiting for Kavya…", joined: false });
  });
  it("says they joined, with a way in", () => {
    expect(sentInvitationLine(mine({ status: "accepted", respondedAt: NOW - 60_000 }), "Kavya", NOW)).toEqual({
      text: "Kavya joined you in the Music Room",
      joined: true,
    });
  });
  it("lets an outcome go once it's old news, but never a wait", () => {
    expect(sentInvitationLine(mine({ status: "declined", respondedAt: NOW - 11 * 60_000 }), "Kavya", NOW)).toBeNull();
    expect(sentInvitationLine(mine({ status: "pending", createdAt: NOW - 60 * 60_000 }), "Kavya", NOW)?.text).toBe(
      "Waiting for Kavya…",
    );
  });
  it("says no and expired plainly", () => {
    expect(sentInvitationLine(mine({ status: "declined", respondedAt: NOW - 60_000 }), "Kavya", NOW)?.text).toBe(
      "Kavya can't right now. Maybe later.",
    );
    expect(sentInvitationLine(mine({ status: "expired" }), "Kavya", NOW)?.text).toBe(
      "Your invitation to the Music Room expired",
    );
  });
  it("names the game a game invitation is to, never the Games Room", () => {
    const game = (over: Partial<DuoInvitation>) => invite({ from: "me", room: "games", activity: "book_cricket", ...over });
    expect(sentInvitationLine(game({ status: "sent" }), "Kavya", NOW)?.text).toBe("Invitation to Book Cricket sent");
    expect(sentInvitationLine(game({ status: "accepted", respondedAt: NOW - 60_000 }), "Kavya", NOW)?.text).toBe(
      "Kavya joined you in Book Cricket",
    );
    expect(sentInvitationLine(game({ status: "expired" }), "Kavya", NOW)?.text).toBe(
      "Your invitation to Book Cricket expired",
    );
  });
});

describe("momentPlace", () => {
  const moment = (type: SharedMoment["type"], room: SharedMoment["room"]): SharedMoment => ({
    id: "m", room, type, title: "", detail: "", createdAt: 1, runId: "r",
  });
  it("goes back to the game a moment came from, not its room", () => {
    expect(momentPlace(moment("book_cricket", "games"))).toEqual({ room: "games", activity: "book_cricket" });
    expect(momentPlace(moment("stone_paper_scissors", "games"))).toEqual({ room: "games", activity: "stone_paper_scissors" });
    expect(momentPlace(moment("campus_bingo", "campus"))).toEqual({ room: "campus", activity: "campus_bingo" });
    expect(momentPlace(moment("campus_memory", "campus"))).toEqual({ room: "campus", activity: "campus_memory" });
  });
  it("goes to the room for what no game made", () => {
    expect(momentPlace(moment("song_loved", "music"))).toEqual({ room: "music", activity: null });
    expect(momentPlace(moment("movie_night", "movie"))).toEqual({ room: "movie", activity: null });
  });
});

describe("roomInvite", () => {
  const away: DuoPresence = { state: "offline", room: null, activity: null };
  const inMusic: DuoPresence = { state: "in_activity", room: "music", activity: null };
  const mine = (over: Partial<DuoInvitation> = {}) => invite({ from: "me", room: "music", activity: null, status: "sent", ...over });
  it("offers an invitation when they're not in the room and nothing is out", () => {
    expect(roomInvite(duo(), "music", away, NOW)).toBe("open");
    expect(roomInvite(duo(), "music", { state: "in_activity", room: "movie", activity: null }, NOW)).toBe("open");
  });
  it("offers none while they're in the room", () => {
    expect(roomInvite(duo(), "music", inMusic, NOW)).toBe("here");
    expect(roomInvite(duo(), "music", { ...inMusic, reconnecting: true }, NOW)).toBe("open");
  });
  it("says yours is out while it waits, seen or not", () => {
    expect(roomInvite(duo([], [mine()]), "music", away, NOW)).toBe("sent");
    expect(roomInvite(duo([], [mine({ status: "pending" })]), "music", away, NOW)).toBe("sent");
    expect(roomInvite(duo([], [mine()]), "movie", away, NOW)).toBe("open");
  });
  it("offers it again once yours is answered or has run out", () => {
    for (const status of ["accepted", "declined", "expired"] as const) {
      expect(roomInvite(duo([], [mine({ status })]), "music", away, NOW)).toBe("open");
    }
    expect(roomInvite(duo([], [mine({ expiresAt: NOW - 1 })]), "music", away, NOW)).toBe("open");
  });
  it("leaves it to Join when they've invited you there", () => {
    expect(roomInvite(duo([], [invite({ room: "music", activity: null })]), "music", away, NOW)).toBe("theirs");
  });
});

describe("an invitation from them that has run out", () => {
  const away: DuoPresence = { state: "offline", room: null, activity: null };
  const theirs = (expiresAt: number) => invite({ room: "music", activity: null, expiresAt });

  it("is no move of yours: Your move offers no Join, just as the tile offers Invite", () => {
    for (const expiresAt of [NOW - 1, NOW]) {
      const d = duo([], [theirs(expiresAt)]);
      expect(yourMoves(d, "Kavya", NOW)).toEqual([]);
      expect(roomInvite(d, "music", away, NOW)).toBe("open");
    }
  });

  it("is a move until then, and both say so", () => {
    const d = duo([], [theirs(NOW + 1)]);
    expect(yourMoves(d, "Kavya", NOW)[0]?.kind).toBe("invitation");
    expect(roomInvite(d, "music", away, NOW)).toBe("theirs");
  });

  it("no longer flags the Duo in Matches", () => {
    const d: Duo = { ...newDuo("duo-1", "p" as ProfileId, 1), lastSeenAt: 1, invitations: [invite({ expiresAt: NOW - 1 })] };
    expect(duoAttention(d, NOW).invitation).toBeNull();
    expect(duoAttention(d, NOW).any).toBe(false);
    expect(duoSummary(d, "Kavya", NOW)).toEqual({ text: "Your Duo · just getting started", flag: false });
  });
});

describe("invitedToGame", () => {
  const mine = (over: Partial<DuoInvitation> = {}) => invite({ from: "me", status: "sent", ...over });

  it("finds yours to this game while it waits, seen or not", () => {
    expect(invitedToGame(duo([], [mine()]), "book_cricket", NOW)).toBe(true);
    expect(invitedToGame(duo([], [mine({ status: "pending" })]), "book_cricket", NOW)).toBe(true);
  });

  it("finds it behind a later invitation of yours somewhere else", () => {
    const music = mine({ id: "inv2", room: "music", activity: null, createdAt: NOW - 60_000 });
    expect(invitedToGame(duo([], [music, mine()]), "book_cricket", NOW)).toBe(true);
  });

  it("lets it go once it's answered or has run out, and never counts theirs or another game's", () => {
    for (const status of ["accepted", "declined", "expired"] as const) {
      expect(invitedToGame(duo([], [mine({ status })]), "book_cricket", NOW)).toBe(false);
    }
    expect(invitedToGame(duo([], [mine({ expiresAt: NOW })]), "book_cricket", NOW)).toBe(false);
    expect(invitedToGame(duo([], [invite()]), "book_cricket", NOW)).toBe(false);
    expect(invitedToGame(duo([], [mine({ activity: "stone_paper_scissors" })]), "book_cricket", NOW)).toBe(false);
  });
});

describe("duoSummary", () => {
  const active = (invitations: DuoInvitation[]): Duo =>
    ({
      status: "active",
      lastSeenAt: 1,
      runs: [],
      moments: [],
      invitations,
      conversation: { unread: 0 },
      activity: { readyAt: null },
    }) as unknown as Duo;
  it("names a game invitation by its game, and a room's by its room", () => {
    expect(duoSummary(active([invite()]), "Kavya", NOW).text).toBe("Book Cricket invitation");
    expect(duoSummary(active([invite({ room: "movie", activity: null })]), "Kavya", NOW).text).toBe(
      "Movie Room invitation",
    );
  });
});

describe("andYouSince", () => {
  it("says matched today on the day, and the date after", () => {
    const day = Date.parse("2026-11-19T12:00:00");
    expect(andYouSince(day, day + 60_000)).toBe("and you, matched today");
    // The day as the device's locale writes it ("19 Nov" in en-IN, "Nov 19" in en-US).
    expect(andYouSince(day, day + 26 * 60 * 60_000)).toBe(`and you, since ${formatShortDate(day)}`);
  });
});
