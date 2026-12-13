import { describe, expect, it } from "vitest";
import { THIS_OR_THAT_QUESTIONS } from "@/data/duoActivities";
import { parseDuo } from "@/lib/parseDuo";
import type {
  BookCricketRun,
  CricketBall,
  CricketInnings,
  Duo,
  FirstHangoutRun,
  MoviePickRun,
  NameGameRun,
  NameRound,
  NeverHaveIEverRun,
  OurQuestionsRun,
  SongSwapRun,
  RoughSketchRun,
  SketchStroke,
  TicTacToeRun,
  ThisOrThatRun,
} from "@/types";
import { parseAppState, saveAppState } from "../persistence";
import { initialSocialState } from "../social";
import { currentRun, finishedSince, isEndedRun, starterFor, withServerRun, withServerRuns } from "./activities";
import { newDuo } from "./model";

const T0 = Date.parse("2026-09-28T10:00:00Z");
const duo = (): Duo => newDuo("duo-1", "profile-1", T0);

const base = {
  startedBy: "me" as const,
  startedAt: T0,
  updatedAt: T0,
  completedAt: null,
  ended: false,
  moment: null,
};

function written(overrides: Partial<OurQuestionsRun> = {}): OurQuestionsRun {
  return {
    ...base,
    id: "run-oq",
    kind: "our_questions",
    status: "readyToReveal",
    version: 3,
    questionId: "oq-small-thing",
    mine: "Rain on the roof.",
    theirs: null,
    partnerAnswered: true,
    ...overrides,
  };
}

const revealed = (overrides: Partial<OurQuestionsRun> = {}) =>
  written({
    status: "completed",
    version: 4,
    theirs: "Mango season.",
    completedAt: T0 + 1000,
    updatedAt: T0 + 1000,
    moment: { id: "moment-server-1", createdAt: T0 + 1000 },
    ...overrides,
  });

describe("server runs in a Duo", () => {
  it("keeps a loaded drawing when a newer or equal server copy omits strokes", () => {
    const strokes: SketchStroke[] = [{ points: [[1, 2, 3], [4, 5, 6]] }];
    const sketch = (over: Partial<RoughSketchRun> = {}): RoughSketchRun => ({
      ...base,
      id: "run-sketch",
      kind: "rough_sketch",
      status: "inProgress",
      version: 3,
      drawer: "me",
      word: "Cutting chai",
      hasDrawing: true,
      strokes,
      guesses: [],
      turn: "them",
      guessed: null,
      ...over,
    });
    const heldWithDrawing = withServerRun(duo(), sketch(), "Aarushi");
    const sameVersionWithoutDrawing = withServerRun(
      heldWithDrawing,
      sketch({ strokes: null }),
      "Aarushi",
    );
    expect(sameVersionWithoutDrawing.runs[0]).toMatchObject({ strokes });

    const newerWithoutDrawing = withServerRun(
      heldWithDrawing,
      sketch({ version: 4, strokes: null, guesses: [{ text: "chai", right: true }] }),
      "Aarushi",
    );
    expect(newerWithoutDrawing.runs[0]).toMatchObject({
      version: 4,
      strokes,
      guesses: [{ text: "chai", right: true }],
    });

    const noDrawingYet = withServerRun(duo(), sketch({ strokes: null, hasDrawing: false }), "Aarushi");
    expect(withServerRun(noDrawingYet, sketch(), "Aarushi").runs[0]).toMatchObject({ strokes });
    expect(withServerRun(heldWithDrawing, sketch({ version: 4 }), "Aarushi").runs[0]).toMatchObject({
      version: 4,
      strokes,
    });
    expect(withServerRun(heldWithDrawing, sketch({ version: 2, strokes: null }), "Aarushi")).toBe(
      heldWithDrawing,
    );
  });

  it("suggests no opener for a game that was ended, even with a round to talk about", () => {
    const never = (over: Partial<NeverHaveIEverRun> = {}): NeverHaveIEverRun => ({
      ...base,
      id: "run-nhie",
      kind: "never_have_i_ever",
      status: "inProgress",
      version: 2,
      questionIds: ["nhie-bunked-lab-film", "nhie-library-nap"],
      rounds: [{ questionId: "nhie-bunked-lab-film", mine: true, theirs: true }],
      sealed: [],
      partnerAnswered: [],
      ...over,
    });
    const ended = never({ status: "completed", ended: true, version: 3, completedAt: T0 + 1000, updatedAt: T0 + 1000 });
    expect(starterFor(ended, "Aarushi")).toBeNull();
    // Seen ending live, it leaves no opener in the chat.
    expect(withServerRun(withServerRun(duo(), never(), "Aarushi"), ended, "Aarushi").starter).toBeNull();
    // Played out, the same rounds would have suggested one.
    expect(starterFor({ ...ended, ended: false }, "Aarushi")).not.toBeNull();
  });

  it("keeps the newest version of a run and ignores an older copy", () => {
    const next = withServerRun(withServerRun(duo(), revealed(), "Aarushi"), written(), "Aarushi");
    expect(next.runs).toHaveLength(1);
    expect(next.runs[0]?.status).toBe("completed");
  });

  it("words the server's moment when a run finishes, once, and suggests an opener only for a finish it saw", () => {
    const watched = withServerRun(withServerRun(duo(), written(), "Aarushi"), revealed(), "Aarushi");
    expect(watched.moments).toEqual([
      expect.objectContaining({
        id: "moment-server-1",
        runId: "run-oq",
        room: "questions",
        type: "our_questions",
        title: "You answered your first question together.",
      }),
    ]);
    expect(watched.starter?.context).toContain("You both answered");
    // The same run again (a live event after the response) adds nothing.
    expect(withServerRun(watched, revealed(), "Aarushi").moments).toHaveLength(1);

    // A run already finished when the Duo loads: its moment, but no opener.
    const loaded = withServerRuns(duo(), [revealed()], "Aarushi");
    expect(loaded.moments).toHaveLength(1);
    expect(loaded.starter).toBeNull();
  });

  it("keeps no moment when the server kept none", () => {
    const game: ThisOrThatRun = {
      ...base,
      id: "run-tt",
      kind: "this_or_that",
      status: "completed",
      version: 9,
      questionIds: ["tt-calls"],
      hand: true,
      rounds: [{ questionId: "tt-calls", mine: 0, theirs: 1, mineFlag: false, theirsFlag: false }],
      sealed: [],
      partnerAnswered: [],
      partnerProgress: 1,
    };
    expect(withServerRun(duo(), game, "Aarushi").moments).toEqual([]);
  });

  it("remembers a This or That hand by its headline and the sides you share, with no tally", () => {
    const round = (questionId: string, mine: 0 | 1, theirs: 0 | 1, theirsFlag = false) =>
      ({ questionId, mine, theirs, mineFlag: false, theirsFlag });
    const game: ThisOrThatRun = {
      ...base,
      id: "run-tt",
      kind: "this_or_that",
      status: "completed",
      version: 9,
      questionIds: ["tt-calls", "tt-chai", "tt-screen"],
      hand: true,
      rounds: [round("tt-calls", 0, 0), round("tt-chai", 0, 0), round("tt-screen", 0, 1, true)],
      sealed: [],
      partnerAnswered: [],
      partnerProgress: 3,
      moment: { id: "m-tt", createdAt: T0 },
    };
    const open = withServerRun(duo(), { ...game, status: "inProgress", version: 1, rounds: [], moment: null }, "Aarushi");
    const played = withServerRun(open, game, "Aarushi");
    expect(played.moments[0]).toMatchObject({
      title: "Aarushi will die on the hill of series.",
      detail: "Texting · Late-night\u00a0chai",
    });
    expect(played.starter).toEqual({
      context: "Aarushi will die on the hill of series.",
      text: "What series should I start next?",
    });
    // One from before the hand keeps the words it always had.
    const older = withServerRun(duo(), { ...game, hand: false }, "Aarushi");
    expect(older.moments[0]).toMatchObject({ title: "You both picked texting.", detail: "2 things in common" });
  });

  it("keeps one sentence of a hand's headline as its title, and the whole line as the opener", () => {
    const rare = THIS_OR_THAT_QUESTIONS.find(({ options }) => options.some((option) => option.rare));
    if (!rare) throw new Error("the deck has no rare side");
    const side = rare.options[0].rare ? 0 : 1;
    const game: ThisOrThatRun = {
      ...base,
      id: "run-tt",
      kind: "this_or_that",
      status: "completed",
      version: 9,
      questionIds: [rare.id],
      hand: true,
      rounds: [{ questionId: rare.id, mine: side, theirs: side, mineFlag: false, theirsFlag: false }],
      sealed: [],
      partnerAnswered: [],
      partnerProgress: 1,
      moment: { id: "m-rare", createdAt: T0 },
    };
    const open = withServerRun(duo(), { ...game, status: "inProgress", version: 1, rounds: [], moment: null }, "Aarushi");
    const played = withServerRun(open, game, "Aarushi");
    const [moment] = played.moments;
    expect(moment?.title).toMatch(/^You both picked .+ over .+\.$/);
    expect(moment?.title).not.toMatch(/Not everyone/);
    expect(played.starter?.context).toBe(`${moment?.title ?? ""} Not everyone does.`);
  });

  it("words a finished swap or film pick, and leaves the rooms to the server", () => {
    const swap: SongSwapRun = {
      ...base,
      id: "run-ss",
      kind: "song_swap",
      status: "completed",
      version: 5,
      mine: "trk-chai-2am",
      theirs: "trk-long-walk",
      partnerAnswered: true,
      moment: { id: "m-ss", createdAt: T0 },
    };
    const swapped = withServerRun(duo(), swap, "Aarushi");
    expect(swapped.moments[0]?.title).toBe("You picked songs for each other.");
    // The server adds both songs to the shared queue (queue:added).
    expect(swapped.music.queue).toEqual([]);

    const pick: MoviePickRun = {
      ...base,
      id: "run-mp",
      kind: "movie_pick",
      status: "completed",
      version: 6,
      rounds: [{ optionIds: ["mov-lab-four"], mine: "mov-lab-four", theirs: "mov-lab-four", partnerPicked: true }],
      chosenId: "mov-lab-four",
      together: true,
      moment: { id: "m-mp", createdAt: T0 },
    };
    const next = withServerRun(duo(), pick, "Aarushi");
    expect(next.moments[0]?.title).toContain("You both picked");
    // The server cues the film for both (media:state).
    expect(next.movie.movieId).toBeNull();
  });

  it("words a finished Tic-tac-toe by who took it, and suggests no opener", () => {
    const playing: TicTacToeRun = {
      ...base,
      id: "run-ttt",
      kind: "tic_tac_toe",
      status: "inProgress",
      version: 4,
      mark: "x",
      board: ["them", "them", null, "me", "me", null, null, null, null],
      moves: [],
      turn: "them",
      line: null,
      winner: null,
    };
    const over: TicTacToeRun = {
      ...playing,
      status: "completed",
      version: 5,
      completedAt: T0 + 1000,
      updatedAt: T0 + 1000,
      moment: { id: "m-ttt", createdAt: T0 + 1000 },
      board: ["them", "them", "them", "me", "me", null, null, null, null],
      turn: null,
      line: [0, 1, 2],
      winner: "them",
    };
    const next = withServerRun(withServerRun(duo(), playing, "Aarushi"), over, "Aarushi");
    expect(next.moments).toEqual([
      expect.objectContaining({
        id: "m-ttt",
        type: "tic_tac_toe",
        room: "games",
        title: "Aarushi took it, three in a line",
        detail: "You played X",
      }),
    ]);
    expect(next.starter).toBeNull();
  });

  it("changes nothing for a second copy of the same version (the live event and the answer's response)", () => {
    const once = withServerRun(withServerRun(duo(), written(), "Aarushi"), revealed(), "Aarushi");
    // A copy, not the same object: the event and the response are parsed apart.
    const again = withServerRun(once, { ...revealed() }, "Aarushi");
    expect(again).toBe(once);
    expect(withServerRun(once, written({ version: 4, mine: "Rain." }), "Aarushi")).toBe(once);
  });

  it("words nothing while the other person's name isn't known, then words it once it is", () => {
    const opened = withServerRun(duo(), written(), null);
    const finished = withServerRun(opened, revealed(), null);
    // Kept, but no "them took it": the words wait for the name, and so does no-one's starter.
    expect(finished.runs.map((run) => run.status)).toEqual(["completed"]);
    expect(finished.moments).toEqual([]);
    expect(finished.starter).toBeNull();
    const worded = withServerRuns(finished, finished.runs, "Aarushi");
    expect(worded.moments).toEqual([expect.objectContaining({ id: "moment-server-1", runId: "run-oq" })]);
    expect(worded.runs).toEqual(finished.runs);
  });

  describe("a finished Name Place Animal Thing game", () => {
    const field = (mine: string, mineScore: number, theirs: string, theirsScore: number) => ({
      mine,
      mineScore,
      theirs,
      theirsScore,
    });
    const M: NameRound = {
      letter: "M",
      fields: {
        name: field("Meera", 10, "Manav", 10),
        place: field("Mumbai", 10, "Manali", 10),
        animal: field("Mongoose", 10, "Monkey", 10),
        thing: field("Maggi", 5, "Maggi", 5),
      },
    };
    const K: NameRound = {
      letter: "K",
      fields: {
        name: field("Kabir", 10, "", 0),
        place: field("Kochi", 10, "Kerala", 10),
        animal: field("Koala", 10, "Kangaroo", 10),
        thing: field("Kite", 10, "Ball", 0),
      },
    };
    const playing = (rounds: NameRound[]): NameGameRun => ({
      ...base,
      id: "run-npat",
      kind: "name_place_animal_thing",
      status: "inProgress",
      version: 6,
      rounds: rounds.slice(0, 2),
      sealed: [],
      partnerAnswered: [3],
      openRound: null,
      openLetter: null,
      openedAt: null,
      totals: { mine: 0, theirs: 0 },
      winner: null,
    });
    const finished = (rounds: NameRound[], totals: NameGameRun["totals"]): NameGameRun => ({
      ...playing(rounds),
      status: "completed",
      version: 7,
      completedAt: T0 + 1000,
      updatedAt: T0 + 1000,
      moment: { id: "m-npat", createdAt: T0 + 1000 },
      rounds,
      partnerAnswered: [],
      totals,
      winner: totals.mine > totals.theirs ? "me" : totals.mine < totals.theirs ? "them" : "draw",
    });

    it("is worded by who took it, and suggests talking about the answer you both wrote", () => {
      const rounds = [K, M, K];
      const next = withServerRun(
        withServerRun(duo(), playing(rounds), "Aarushi"),
        finished(rounds, { mine: 115, theirs: 75 }),
        "Aarushi",
      );
      expect(next.moments).toEqual([
        expect.objectContaining({
          id: "m-npat",
          type: "name_place_animal_thing",
          room: "games",
          title: "You took it, 115 to 75",
          detail: "Letters K, M and K",
        }),
      ]);
      expect(next.starter).toEqual({
        context: "You both wrote Maggi for M.",
        text: "We both wrote Maggi. What made you think of it?",
      });
    });

    it("suggests no opener when nothing was the same", () => {
      const rounds = [K, K, K];
      const next = withServerRun(
        withServerRun(duo(), playing(rounds), "Aarushi"),
        finished(rounds, { mine: 120, theirs: 60 }),
        "Aarushi",
      );
      expect(next.moments[0]?.title).toBe("You took it, 120 to 60");
      expect(next.starter).toBeNull();
    });
  });

  it("pins a saved first-hangout plan to the Duo", () => {
    const plan: FirstHangoutRun = {
      ...base,
      id: "run-fh",
      kind: "first_hangout",
      status: "completed",
      version: 7,
      mine: { where: ["Coffee"], mood: ["Chill"], when: ["Evening"] },
      theirs: { where: ["Coffee"], mood: ["Chill"], when: ["Weekend"] },
      partnerAnswered: true,
      saved: true,
      moment: null,
    };
    expect(withServerRun(duo(), plan, "Aarushi").savedPlanRunId).toBe("run-fh");
  });

  it("finds the run a screen plays: the open one, else the newest", () => {
    const done = revealed({ id: "old" });
    const open = written({ id: "open", status: "inProgress", mine: null, updatedAt: T0 - 5 });
    const state = withServerRuns(duo(), [done, open], "Aarushi");
    expect(currentRun(state, "our_questions")?.id).toBe("open");
    expect(currentRun(withServerRuns(duo(), [done], "Aarushi"), "our_questions")?.id).toBe("old");
  });

  describe("a finished Book Cricket game", () => {
    const six: CricketBall = { page: 146, result: "runs", runs: 6 };
    const four: CricketBall = { page: 124, result: "runs", runs: 4 };
    const two: CricketBall = { page: 12, result: "runs", runs: 2 };
    const out: CricketBall = { page: 140, result: "out", runs: 0 };
    // Every ball but a no-ball is legal, the out ball too (as the server counts).
    const first: CricketInnings = { batter: "me", balls: [six, four, out], done: true, legalBalls: 3, out: true, total: 10 };
    const chase: CricketInnings = { batter: "them", balls: [four, four], done: false, legalBalls: 2, out: false, total: 8 };
    const chasing: BookCricketRun = {
      ...base,
      id: "run-bc",
      kind: "book_cricket",
      status: "inProgress",
      version: 8,
      batting: "them",
      innings: [first, chase],
      target: 11,
      winner: null,
    };
    const over = (winner: BookCricketRun["winner"], last: CricketInnings): BookCricketRun => ({
      ...chasing,
      status: "completed",
      version: 9,
      completedAt: T0 + 1000,
      updatedAt: T0 + 1000,
      moment: { id: "m-bc", createdAt: T0 + 1000 },
      batting: null,
      innings: [first, last],
      winner,
    });
    const finish = (run: BookCricketRun) => withServerRun(withServerRun(duo(), chasing, "Aarushi"), run, "Aarushi");

    it("is worded by who took it, the winner's runs first, and suggests no opener", () => {
      const chased: CricketInnings = { ...chase, balls: [four, four, four], done: true, legalBalls: 3, total: 12 };
      const next = finish(over("them", chased));
      expect(next.moments).toEqual([
        expect.objectContaining({ id: "m-bc", type: "book_cricket", room: "games", title: "Aarushi took it, 12 to 10", detail: "6 balls" }),
      ]);
      expect(next.starter).toBeNull();
    });

    it("is a draw, the runs level, when the chase ends level", () => {
      const level: CricketInnings = { ...chase, balls: [four, four, two, out], done: true, legalBalls: 4, out: true, total: 10 };
      expect(finish(over("draw", level)).moments[0]).toEqual(
        expect.objectContaining({ title: "A draw, 10 to 10", detail: "7 balls" }),
      );
    });

    it("claims no winner for a game that was ended", () => {
      const ended: BookCricketRun = { ...over(null, chase), batting: "them" };
      expect(finish(ended).moments[0]).toEqual(
        expect.objectContaining({ title: "You played Book Cricket together.", detail: "Played together" }),
      );
    });
  });
});

describe("Duos stored on this device", () => {
  const stored = {
    id: "duo-1",
    profileId: "profile-1",
    createdAt: T0,
    lastSeenAt: T0,
    runs: [{ id: "old-run", kind: "our_questions", status: "readyToReveal", theirs: "Simulated answer" }],
    moments: [{ id: "moment-1", type: "our_questions", title: "Simulated", runId: "old-run" }],
    starter: { context: "You both picked late-night chai.", text: "Where?" },
    music: { queue: [{ id: "q1", trackId: "trk-chai-2am", addedBy: "them" }], reactions: [] },
    invitations: [{ id: "inv-1", from: "them", room: "music", createdAt: T0, status: "pending" }],
    roomVisits: { music: T0 },
  };

  it("drops history saved before the partner was real (once), and never reads runs back", () => {
    const duoFromOldBuild = parseDuo(stored);
    expect(duoFromOldBuild).toMatchObject({
      runs: [],
      moments: [],
      starter: null,
      invitations: [],
      roomVisits: { music: T0 },
    });
    expect(duoFromOldBuild?.music.queue).toEqual([]);

    const sealed = parseDuo({ ...stored, sealed: true, movie: { subtitles: false } });
    expect(sealed?.runs).toEqual([]);
    // The shared history is the server's as well (Phase 16): it loads from
    // `GET /v1/duos/{id}/moments`, so no build reads it back from the device.
    expect(sealed?.moments).toEqual([]);
    // The rooms are the server's: only this device's own choice of subtitles stays.
    expect(sealed?.music.queue).toEqual([]);
    expect(sealed?.invitations).toEqual([]);
    expect(sealed?.movie.subtitles).toBe(false);
  });

  it("saves Duos sealed, without runs or the conversation", () => {
    const writes: string[] = [];
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(_key: string, value: string) {
      writes.push(value);
    };
    try {
      const withRun = withServerRun(duo(), written(), "Aarushi");
      saveAppState("user-1", {
        settings: parseAppState(null).settings,
        social: { ...initialSocialState(), duos: [withRun] },
      });
    } finally {
      Storage.prototype.setItem = original;
    }
    const saved = JSON.parse(writes.at(-1) ?? "{}") as { social: { duos: Record<string, unknown>[] } };
    const [first] = saved.social.duos;
    expect(first?.sealed).toBe(true);
    expect(first?.runs).toEqual([]);
    expect(first?.messages).toEqual([]);
    expect(first?.activity).toBeUndefined();
  });
});

describe("isEndedRun", () => {
  const base = {
    id: "ended-1",
    startedBy: "me" as const,
    startedAt: 1,
    updatedAt: 2,
    completedAt: 2,
    version: 3,
    moment: null,
    ended: false,
  };
  const ttt = (over: Partial<TicTacToeRun>): TicTacToeRun => ({
    ...base,
    kind: "tic_tac_toe",
    status: "completed",
    mark: "x",
    board: [null, null, null, null, null, null, null, null, null],
    moves: [],
    turn: null,
    line: null,
    winner: null,
    ...over,
  });

  it("follows the server's ended on a completed run", () => {
    expect(isEndedRun(ttt({ ended: true }))).toBe(true);
    expect(isEndedRun(ttt({ ended: false, winner: "me" }))).toBe(false);
  });

  it("never reads a draw, or a game still going, as ended", () => {
    expect(isEndedRun(ttt({ ended: false, winner: "draw" }))).toBe(false);
    expect(isEndedRun(ttt({ ended: false, winner: null }))).toBe(false);
    expect(isEndedRun(ttt({ status: "inProgress", ended: false }))).toBe(false);
  });

  it("reads an ended run of a kind without winners as ended", () => {
    const tot: ThisOrThatRun = {
      ...base,
      kind: "this_or_that",
      status: "completed",
      questionIds: [],
      hand: true,
      rounds: [],
      sealed: [],
      partnerAnswered: [],
      partnerProgress: 0,
      ended: true,
    };
    expect(isEndedRun(tot)).toBe(true);
    expect(isEndedRun({ ...tot, ended: false })).toBe(false);
  });
});

describe("finishedSince: a finish that dates the games summary", () => {
  const open = written();
  const done = revealed();
  const withRuns = (...runs: OurQuestionsRun[]): Duo => ({ ...duo(), runs });

  it("is true when a run the Duo had open comes back finished", () => {
    const before = withRuns(open);
    expect(finishedSince(before, withServerRun(before, done, "Kavya"))).toBe(true);
  });

  it("is true for a finish the Duo had never seen the run of", () => {
    const before = withRuns();
    expect(finishedSince(before, withServerRun(before, done, "Kavya"))).toBe(true);
  });

  it("is false for a second copy of the same finish, and for an older copy", () => {
    const before = withRuns(done);
    expect(finishedSince(before, withServerRun(before, done, "Kavya"))).toBe(false);
    expect(finishedSince(before, withServerRun(before, open, "Kavya"))).toBe(false);
  });

  it("is false for a run still going, and for one that was ended (it isn't played)", () => {
    const before = withRuns(open);
    expect(finishedSince(before, withServerRun(before, written({ version: 4, mine: "Rain." }), "Kavya"))).toBe(false);
    const ended = revealed({ ended: true, moment: null });
    expect(finishedSince(before, withServerRun(before, ended, "Kavya"))).toBe(false);
  });

  it("is false when there's no Duo to change", () => {
    expect(finishedSince(withRuns(open), undefined)).toBe(false);
  });
});
