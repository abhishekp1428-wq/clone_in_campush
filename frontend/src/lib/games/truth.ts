// Truth or Dare's phases, as the screen reads them from the server's run
// (rules/truth.py): three turns each; a turn is a pick (truth or dare) and then a
// reply (a truth answered or skipped, a dare done or skipped).
import type { TodTurn, TruthOrDareRun } from "@/types";

export const TURNS = 6;
/** A truth's answer, as the server takes it (after trimming). */
export const TEXT_MIN = 3;
export const TEXT_MAX = 200;

export type TodPhase = "pick" | "reply" | "waiting" | "finished";

export interface TodState {
  phase: TodPhase;
  turnNumber: number;
  /** The turn under way, once its card is drawn. */
  current: TodTurn | null;
}

export function todState(run: TruthOrDareRun): TodState {
  if (run.status === "completed" || run.turn === null) {
    return { phase: "finished", turnNumber: run.turnNumber, current: null };
  }
  const current = run.turns.find((turn) => turn.number === run.turnNumber) ?? null;
  if (run.turn === "them") return { phase: "waiting", turnNumber: run.turnNumber, current };
  return { phase: current ? "reply" : "pick", turnNumber: run.turnNumber, current };
}

/** Whether a truth's answer can be sent as written. */
export function canSend(text: string): boolean {
  const length = text.trim().length;
  return length >= TEXT_MIN && length <= TEXT_MAX;
}
