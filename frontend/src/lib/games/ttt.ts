import type { MomentText } from "@/lib/activities";
import type { Participant, TicTacToeRun, TttMark, TurnMove } from "@/types";

export const TTT_PLACES = [
  "the top left corner",
  "the top middle",
  "the top right corner",
  "the middle left",
  "the middle",
  "the middle right",
  "the bottom left corner",
  "the bottom middle",
  "the bottom right corner",
] as const;

export function cellName(cell: number, owner: Participant | null, mark: TttMark, partnerName: string): string {
  const row = Math.floor(cell / 3) + 1;
  const column = (cell % 3) + 1;
  if (owner === null) return `Row ${row}, column ${column}, empty`;
  const symbol = owner === "me" ? mark : mark === "x" ? "o" : "x";
  const player = owner === "me" ? "your" : `${partnerName}'s`;
  return `Row ${row}, column ${column}, ${player} ${symbol.toUpperCase()}`;
}

export function tttMoveLine(move: TurnMove, _mark: TttMark, partnerName: string): string {
  const player = move.by === "me" ? "You" : partnerName;
  const place = TTT_PLACES[move.at];
  return `${player} took ${place}.`;
}

export function markLine(mark: TttMark): string {
  return `You're ${mark.toUpperCase()}`;
}

export function tttMoment(run: TicTacToeRun, partnerName: string): MomentText {
  const detail = `You played ${run.mark.toUpperCase()}`;
  if (run.winner === "me") return { title: "You took it, three in a line", detail };
  if (run.winner === "them") return { title: `${partnerName} took it, three in a line`, detail };
  if (run.winner === "draw") return { title: "A draw, every square taken", detail };
  return { title: "You played Tic-tac-toe together.", detail: "Played together" };
}
