import type { MomentText } from "@/lib/activities";
import { scoreFor } from "@/lib/games/results";
import type { ChessResult, ChessRun, LudoRun, QuizBattleRun, WordBattleRun } from "@/types";

const CHESS_ENDS: Readonly<Record<ChessResult, string>> = {
  checkmate: "checkmate",
  stalemate: "stalemate",
  repetition: "the same position three times",
  fifty_moves: "fifty moves with no capture",
  material: "not enough pieces left to mate",
  resigned: "a resignation",
};

export function chessMoment(run: ChessRun, partnerName: string): MomentText {
  const detail = `You played ${run.color}, ${run.moves.length} moves`;
  if (run.winner === "me") return { title: `You won at chess, by ${CHESS_ENDS[run.result ?? "checkmate"]}`, detail };
  if (run.winner === "them") return { title: `${partnerName} won at chess, by ${CHESS_ENDS[run.result ?? "checkmate"]}`, detail };
  if (run.winner === "draw") return { title: `A draw at chess: ${CHESS_ENDS[run.result ?? "stalemate"]}`, detail };
  return { title: "You played chess together.", detail: "Played together" };
}

export function ludoMoment(run: LudoRun, partnerName: string): MomentText {
  const home = (tokens: number[]) => tokens.filter((pos) => pos === 56).length;
  const detail = `${home(run.mine)} to ${home(run.theirs)} tokens home`;
  if (run.winner === "me") return { title: "You got all four home first", detail };
  if (run.winner === "them") return { title: `${partnerName} got all four home first`, detail };
  return { title: "You played Ludo together.", detail: "Played together" };
}

function scored(run: QuizBattleRun | WordBattleRun, partnerName: string, game: string): MomentText {
  const detail = `${run.totals.mine + run.totals.theirs} points between you`;
  if (run.winner === null) return { title: `You played ${game} together.`, detail: "Played together" };
  const score = scoreFor(run.kind, run.totals, run.winner);
  if (run.winner === "draw") return { title: `A draw at ${game}, ${score}`, detail };
  return { title: `${run.winner === "me" ? "You" : partnerName} took ${game}, ${score}`, detail };
}

export function quizMoment(run: QuizBattleRun, partnerName: string): MomentText {
  return scored(run, partnerName, "Quiz Battle");
}

export function wordMoment(run: WordBattleRun, partnerName: string): MomentText {
  return scored(run, partnerName, "Word Battle");
}
