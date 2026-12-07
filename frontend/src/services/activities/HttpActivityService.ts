import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type {
  ActivityAnswer,
  ActivityKind,
  ActivitySummary,
  Choice,
  DuoActivityRun,
  DuoId,
  SketchPoint,
} from "@/types";
import type { ActivityService } from "./ActivityService";

type Schemas = components["schemas"];
export type RunDto =
  | Schemas["ChoiceRunOut"]
  | Schemas["TwoTruthsRunOut"]
  | Schemas["GuessMeRunOut"]
  | Schemas["WrittenRunOut"]
  | Schemas["HangoutRunOut"]
  | Schemas["BingoRunOut"]
  | Schemas["SongSwapRunOut"]
  | Schemas["MoviePickRunOut"]
  | Schemas["LikelyRunOut"]
  | Schemas["NeverRunOut"]
  | Schemas["SpsRunOut"]
  | Schemas["NameRunOut"]
  | Schemas["CricketRunOut"]
  | Schemas["TttRunOut"]
  | Schemas["DotsRunOut"]
  | Schemas["DropFourRunOut"]
  | Schemas["PetalsRunOut"]
  | Schemas["SketchRunOut"]
  | Schemas["TruthOrDareRunOut"]
  | Schemas["RaceRunOut"]
  | Schemas["SwimRunOut"]
  | Schemas["ChessRunOut"]
  | Schemas["LudoRunOut"]
  | Schemas["QuizRunOut"]
  | Schemas["WordRunOut"];

const choice = (value: number): Choice => (value === 1 ? 1 : 0);
const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

/** An After Dark pack's cards, by id; the server sends only this run's own. */
const toPrompts = (prompts: readonly { id: string; prompt: string }[]): Readonly<Record<string, string>> =>
  Object.fromEntries(prompts.map((card) => [card.id, card.prompt]));

// The kinds a newer server has sent that this build doesn't know: each is said once.
const unknownKinds = new Set<string>();

function unknownKind(kind: string): null {
  if (!unknownKinds.has(kind)) {
    unknownKinds.add(kind);
    console.warn(`Skipped an activity run of a kind this build doesn't know: ${kind}`);
  }
  return null;
}

/**
 * A run from the server (or a realtime event), as the app keeps it; null for a
 * kind this build doesn't know (a tab left open across a deploy that added
 * one), which is skipped rather than breaking everything loaded with it.
 */
export function runOf(dto: RunDto): DuoActivityRun | null {
  // Read before the switch narrows it away: the server may know more kinds than this build.
  const kind: string = dto.kind;
  const base = {
    id: dto.id,
    status: dto.status,
    startedBy: dto.startedBy,
    startedAt: Date.parse(dto.startedAt),
    updatedAt: Date.parse(dto.updatedAt),
    completedAt: time(dto.completedAt),
    ended: dto.ended,
    version: dto.version,
    moment: dto.moment ? { id: dto.moment.id, createdAt: Date.parse(dto.moment.createdAt) } : null,
  };
  switch (dto.kind) {
    case "this_or_that":
    case "would_you_rather": {
      const fields = {
        questionIds: dto.questionIds,
        rounds: dto.rounds.map((r) => ({
          questionId: r.questionId,
          mine: choice(r.mine),
          theirs: choice(r.theirs),
        })),
        sealed: dto.sealed.map((s) => ({ questionId: s.questionId, mine: choice(s.mine) })),
        partnerAnswered: dto.partnerAnswered,
      };
      return dto.kind === "this_or_that"
        ? { ...base, kind: "this_or_that", ...fields }
        : { ...base, kind: "would_you_rather", ...fields };
    }
    case "two_truths":
      return {
        ...base,
        kind: "two_truths",
        author: dto.author,
        statements: dto.statements ?? null,
        lieIndex: dto.lieIndex ?? null,
        guess: dto.guess ?? null,
      };
    case "guess_me":
      return {
        ...base,
        kind: "guess_me",
        questionIds: dto.questionIds,
        prompts: dto.prompts.map((p) => ({ questionId: p.questionId, options: p.options })),
        rounds: dto.rounds.map((r) => ({
          questionId: r.questionId,
          options: r.options,
          guess: r.guess,
          answer: r.answer,
        })),
        partnerAnswered: dto.partnerAnswered,
      };
    case "our_questions":
    case "campus_memory": {
      const fields = {
        questionId: dto.questionId,
        mine: dto.mine ?? null,
        theirs: dto.theirs ?? null,
        partnerAnswered: dto.partnerAnswered,
      };
      return dto.kind === "our_questions"
        ? { ...base, kind: "our_questions", ...fields }
        : { ...base, kind: "campus_memory", ...fields };
    }
    case "first_hangout":
      return {
        ...base,
        kind: "first_hangout",
        mine: dto.mine ? { where: dto.mine.where, mood: dto.mine.mood, when: dto.mine.when } : null,
        theirs: dto.theirs
          ? { where: dto.theirs.where, mood: dto.theirs.mood, when: dto.theirs.when }
          : null,
        partnerAnswered: dto.partnerAnswered,
        saved: dto.saved,
      };
    case "campus_bingo":
      return {
        ...base,
        kind: "campus_bingo",
        mine: dto.mine ?? null,
        theirs: dto.theirs ?? null,
        partnerAnswered: dto.partnerAnswered,
      };
    case "song_swap":
      return {
        ...base,
        kind: "song_swap",
        mine: dto.mine ?? null,
        theirs: dto.theirs ?? null,
        partnerAnswered: dto.partnerAnswered,
      };
    case "movie_pick":
      return {
        ...base,
        kind: "movie_pick",
        rounds: dto.rounds.map((r) => ({
          optionIds: r.optionIds,
          mine: r.mine ?? null,
          theirs: r.theirs ?? null,
          partnerPicked: r.partnerPicked,
        })),
        chosenId: dto.chosenId ?? null,
        together: dto.together ?? null,
      };
    case "who_more_likely":
    case "who_more_likely_after_dark":
      return {
        ...base,
        kind: dto.kind,
        questionIds: dto.questionIds,
        prompts: toPrompts(dto.prompts),
        rounds: dto.rounds.map((r) => ({ questionId: r.questionId, mine: r.mine, theirs: r.theirs })),
        sealed: dto.sealed.map((s) => ({ questionId: s.questionId, mine: s.mine })),
        partnerAnswered: dto.partnerAnswered,
      };
    case "never_have_i_ever":
    case "never_have_i_ever_after_dark":
      return {
        ...base,
        kind: dto.kind,
        questionIds: dto.questionIds,
        prompts: toPrompts(dto.prompts),
        rounds: dto.rounds.map((r) => ({ questionId: r.questionId, mine: r.mine, theirs: r.theirs })),
        sealed: dto.sealed.map((s) => ({ questionId: s.questionId, mine: s.mine })),
        partnerAnswered: dto.partnerAnswered,
      };
    case "stone_paper_scissors":
      return {
        ...base,
        kind: "stone_paper_scissors",
        rounds: dto.rounds.map((r) => ({ mine: r.mine, theirs: r.theirs, winner: r.winner })),
        score: { mine: dto.score.mine, theirs: dto.score.theirs },
        sealed: dto.sealed,
        partnerThrew: dto.partnerThrew,
        winner: dto.winner,
      };
    case "name_place_animal_thing": {
      const field = (f: Schemas["NameFieldOut"]) => ({
        mine: f.mine,
        mineScore: f.mineScore,
        theirs: f.theirs,
        theirsScore: f.theirsScore,
      });
      return {
        ...base,
        kind: "name_place_animal_thing",
        rounds: dto.rounds.map((r) => ({
          letter: r.letter,
          fields: {
            name: field(r.fields.name),
            place: field(r.fields.place),
            animal: field(r.fields.animal),
            thing: field(r.fields.thing),
          },
        })),
        sealed: dto.sealed,
        partnerAnswered: dto.partnerAnswered,
        openRound: dto.openRound,
        openLetter: dto.openLetter,
        openedAt: time(dto.openedAt),
        totals: { mine: dto.totals.mine, theirs: dto.totals.theirs },
        winner: dto.winner,
      };
    }
    case "book_cricket":
      return {
        ...base,
        kind: "book_cricket",
        batting: dto.batting,
        innings: dto.innings.map((i) => ({
          batter: i.batter,
          balls: i.balls.map((b) => ({ page: b.page, result: b.result, runs: b.runs })),
          done: i.done,
          legalBalls: i.legalBalls,
          out: i.out,
          total: i.total,
        })),
        target: dto.target,
        winner: dto.winner,
      };
    case "chess":
      return {
        ...base,
        kind: "chess",
        color: dto.color,
        board: dto.board,
        moves: dto.moves.map((m) => ({
          by: m.by,
          from: m.fromSquare,
          to: m.toSquare,
          promotion: m.promotion,
          captured: m.captured,
          check: m.check,
          madeAt: Date.parse(m.madeAt),
        })),
        turn: dto.turn,
        legal: dto.legal.map((m) => ({ from: m.fromSquare, to: m.toSquare, promotes: m.promotes })),
        inCheck: dto.inCheck,
        result: dto.result,
        winner: dto.winner,
      };
    case "ludo":
      return {
        ...base,
        kind: "ludo",
        color: dto.color,
        mine: dto.mine,
        theirs: dto.theirs,
        turn: dto.turn,
        dice: dto.dice,
        choices: dto.choices,
        key: dto.key,
        steps: dto.steps.map((s) => ({
          by: s.by,
          dice: s.dice,
          token: s.token,
          from: s.fromPos,
          to: s.toPos,
          captured: s.captured,
          auto: s.auto,
          passed: s.passed,
        })),
        winner: dto.winner,
      };
    case "quiz_battle":
      return {
        ...base,
        kind: "quiz_battle",
        roundsTotal: dto.roundsTotal,
        seconds: dto.seconds,
        openRound: dto.openRound,
        openQuestion: dto.openQuestion,
        openedAt: time(dto.openedAt),
        rounds: dto.rounds,
        sealed: dto.sealed,
        partnerAnswered: dto.partnerAnswered,
        totals: dto.totals,
        winner: dto.winner,
      };
    case "word_battle":
      return {
        ...base,
        kind: "word_battle",
        roundsTotal: dto.roundsTotal,
        seconds: dto.seconds,
        openRound: dto.openRound,
        openRack: dto.openRack,
        openedAt: time(dto.openedAt),
        rounds: dto.rounds,
        sealed: dto.sealed,
        sealedPlays: dto.sealedPlays,
        partnerAnswered: dto.partnerAnswered,
        totals: dto.totals,
        winner: dto.winner,
      };
    case "tic_tac_toe":
      return {
        ...base,
        kind: "tic_tac_toe",
        mark: dto.mark,
        board: dto.board,
        moves: dto.moves.map((move) => ({ by: move.by, at: move.at, madeAt: Date.parse(move.madeAt) })),
        turn: dto.turn,
        line: dto.line,
        winner: dto.winner,
      };
    case "dots_and_boxes":
      return {
        ...base,
        kind: "dots_and_boxes",
        lines: dto.lines,
        boxes: dto.boxes,
        moves: dto.moves.map((move) => ({
          by: move.by,
          at: move.at,
          madeAt: Date.parse(move.madeAt),
          closed: move.closed,
        })),
        turn: dto.turn,
        score: { mine: dto.score.mine, theirs: dto.score.theirs },
        winner: dto.winner,
      };
    case "drop_four":
      return {
        ...base,
        kind: "drop_four",
        columns: dto.columns,
        moves: dto.moves.map((move) => ({ by: move.by, at: move.at, madeAt: Date.parse(move.madeAt) })),
        turn: dto.turn,
        line: dto.line,
        winner: dto.winner,
      };
    case "petals":
      return {
        ...base,
        kind: "petals",
        setter: dto.setter,
        offers: dto.offers,
        word: dto.word,
        hint: dto.hint,
        pattern: dto.pattern,
        guesses: dto.guesses,
        wrong: dto.wrong,
        turn: dto.turn,
        winner: dto.winner,
      };
    case "rough_sketch":
      return {
        ...base,
        kind: "rough_sketch",
        drawer: dto.drawer,
        word: dto.word,
        hasDrawing: dto.hasDrawing,
        strokes:
          dto.strokes?.map((stroke) => ({
            points: stroke.points.map(
              (point): SketchPoint => [point[0] ?? 0, point[1] ?? 0, point[2] ?? 0],
            ),
          })) ?? null,
        guesses: dto.guesses,
        turn: dto.turn,
        guessed: dto.guessed,
      };
    case "truth_or_dare":
      return {
        ...base,
        kind: "truth_or_dare",
        turns: dto.turns.map((turn) => ({
          number: turn.number,
          by: turn.by,
          choice: turn.choice,
          card: turn.card,
          outcome: turn.outcome ?? null,
          text: turn.text ?? null,
        })),
        turn: dto.turn ?? null,
        turnNumber: dto.turnNumber,
      };
    case "egg_race":
      return {
        ...base,
        kind: "egg_race",
        cols: dto.cols,
        rows: dto.rows,
        walls: dto.walls,
        start: [dto.start[0] ?? 0, dto.start[1] ?? 0],
        egg: [dto.egg[0] ?? 0, dto.egg[1] ?? 0],
        mine: dto.mine ? { moves: dto.mine.moves, timeMs: dto.mine.timeMs } : null,
        theirs: dto.theirs ? { moves: dto.theirs.moves, timeMs: dto.theirs.timeMs } : null,
        partnerFinished: dto.partnerFinished,
        winner: dto.winner ?? null,
      };
    case "swim_team":
      return {
        ...base,
        kind: "swim_team",
        role: dto.role,
        seed: dto.seed,
        submitted: dto.submitted,
        distance: dto.distance ?? null,
      };
    default:
      return unknownKind(kind);
  }
}

/** A run the app asked for by its id, or just started or answered: one this build can't show is an error. */
export function toRun(dto: RunDto): DuoActivityRun {
  const run = runOf(dto);
  if (!run) throw new Error(`This version of the app can't show a ${dto.kind} run.`);
  return run;
}

/** The server's activity summary, as the app keeps it. */
export function toActivitySummary(dto: Schemas["ActivitySummary"]): ActivitySummary {
  return { runs: dto.runs, readyAt: time(dto.readyAt) };
}

const path = (duoId: DuoId, runId?: string, action?: string) =>
  `/v1/duos/${encodeURIComponent(duoId)}/activity-runs` +
  (runId ? `/${encodeURIComponent(runId)}` : "") +
  (action ? `/${action}` : "");

export class HttpActivityService implements ActivityService {
  async list(
    duoId: DuoId,
    options: { kind?: ActivityKind; limit?: number } = {},
  ): Promise<DuoActivityRun[]> {
    const query = new URLSearchParams();
    if (options.kind) query.set("kind", options.kind);
    if (options.limit !== undefined) query.set("limit", String(options.limit));
    const suffix = query.size > 0 ? `?${query.toString()}` : "";
    const dto = await api.get<Schemas["RunsPage"]>(`${path(duoId)}${suffix}`);
    // A run of a kind this build doesn't know is left out; the rest still load.
    return dto.items.map(runOf).filter((run): run is DuoActivityRun => run !== null);
  }

  async get(duoId: DuoId, runId: string): Promise<DuoActivityRun> {
    return toRun(await api.get<RunDto>(path(duoId, runId)));
  }

  async start(duoId: DuoId, kind: ActivityKind): Promise<DuoActivityRun> {
    const body: Schemas["RunStart"] = { kind };
    // Starting again resumes the open run, so resending is harmless.
    const dto = await api.post<RunDto>(path(duoId), body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 1,
    });
    return toRun(dto);
  }

  async answer(
    duoId: DuoId,
    runId: string,
    commandId: string,
    roundKey: string,
    answer: ActivityAnswer,
  ): Promise<DuoActivityRun> {
    const body: Schemas["AnswerIn"] = { clientCommandId: commandId, roundKey, answer };
    // The server replays an answer sent with the same command id, so resending is safe.
    const dto = await api.post<RunDto>(path(duoId, runId, "answers"), body, {
      idempotencyKey: commandId,
      retries: 2,
    });
    return toRun(dto);
  }

  async reveal(duoId: DuoId, runId: string): Promise<DuoActivityRun> {
    return this.act(duoId, runId, "reveal");
  }

  async end(duoId: DuoId, runId: string): Promise<DuoActivityRun> {
    return this.act(duoId, runId, "end");
  }

  async savePlan(duoId: DuoId, runId: string): Promise<DuoActivityRun> {
    return this.act(duoId, runId, "save-plan");
  }

  async nextMovieRound(duoId: DuoId, runId: string, after: number): Promise<DuoActivityRun> {
    const body: Schemas["NextRound"] = { after };
    return this.act(duoId, runId, "rounds", body);
  }

  async chooseMovie(duoId: DuoId, runId: string, movieId: string): Promise<DuoActivityRun> {
    const body: Schemas["ChooseMovie"] = { movieId };
    return this.act(duoId, runId, "choose", body);
  }

  /** Each of these gives the same answer when repeated, so a retry is safe. */
  private async act(
    duoId: DuoId,
    runId: string,
    action: string,
    body?: unknown,
  ): Promise<DuoActivityRun> {
    const dto = await api.post<RunDto>(path(duoId, runId, action), body, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
    return toRun(dto);
  }
}
