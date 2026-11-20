import type { ActivityAnswer, ActivityKind, DuoActivityRun, DuoId } from "@/types";

/**
 * Duo activities on the server. Every run comes back as the student sees it:
 * the other person's answers only once revealed. Failures are ApiErrors:
 * `duo_not_found` (404), `duo_ended` (410), `run_not_found`, `already_answered`
 * and `run_closed` (409), `not_your_part` (409: the other person's part of Two
 * Truths), `not_ready` (425: both haven't answered yet), `answer_invalid` (422),
 * `rate_limited`.
 */
export interface ActivityService {
  /** The Duo's runs, most recently changed first. */
  list(duoId: DuoId, options?: { kind?: ActivityKind; limit?: number }): Promise<DuoActivityRun[]>;
  get(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Starts an activity, or resumes the Duo's open run of it. The server picks the questions. */
  start(duoId: DuoId, kind: ActivityKind): Promise<DuoActivityRun>;
  /**
   * Seals one answer. `commandId` names it: sending it again (a retry) returns the
   * run without answering twice.
   */
  answer(
    duoId: DuoId,
    runId: string,
    commandId: string,
    roundKey: string,
    answer: ActivityAnswer,
  ): Promise<DuoActivityRun>;
  /** Both answers, once both are in (`not_ready` before). Completes the run. */
  reveal(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Ends an unfinished game: it frees the slot and counts as not played. */
  end(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Pins a revealed first-hangout plan to the Duo. */
  savePlan(duoId: DuoId, runId: string): Promise<DuoActivityRun>;
  /** Another round of "What should we watch?" after round `after` (the same one if both ask). */
  nextMovieRound(duoId: DuoId, runId: string, after: number): Promise<DuoActivityRun>;
  /** Settles on a film one of you picked; completes the movie pick. */
  chooseMovie(duoId: DuoId, runId: string, movieId: string): Promise<DuoActivityRun>;
}
