import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type {
  ActivityAnswer,
  ActivityKind,
  ActivitySummary,
  Choice,
  DuoActivityRun,
  DuoId,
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
  | Schemas["CricketRunOut"];

const choice = (value: number): Choice => (value === 1 ? 1 : 0);
const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

/** A run from the server (or a realtime event), as the app keeps it. */
export function toRun(dto: RunDto): DuoActivityRun {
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
      return {
        ...base,
        kind: "who_more_likely",
        questionIds: dto.questionIds,
        rounds: dto.rounds.map((r) => ({ questionId: r.questionId, mine: r.mine, theirs: r.theirs })),
        sealed: dto.sealed.map((s) => ({ questionId: s.questionId, mine: s.mine })),
        partnerAnswered: dto.partnerAnswered,
      };
    case "never_have_i_ever":
      return {
        ...base,
        kind: "never_have_i_ever",
        questionIds: dto.questionIds,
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
  }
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
    return dto.items.map(toRun);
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
