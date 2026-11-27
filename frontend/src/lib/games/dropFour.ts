import type { MomentText } from "@/lib/activities";
import type { DropFourRun, TurnMove } from "@/types";

const COLUMN_HEIGHT = 6;

export function columnName(column: number, height: number): string {
  const spaces = COLUMN_HEIGHT - height;
  return `Column ${column + 1}, ${spaces <= 0 ? "full" : `${spaces} free`}`;
}

export function dropMoveLine(move: TurnMove, partnerName: string): string {
  const who = move.by === "me" ? "You" : partnerName;
  return `${who} dropped into column ${move.at + 1}.`;
}

export function dropFourMoment(run: DropFourRun, partnerName: string): MomentText {
  if (run.winner === "me") {
    return { title: "You took it, four in a line", detail: `${run.moves.length} discs` };
  }
  if (run.winner === "them") {
    return { title: `${partnerName} took it, four in a line`, detail: `${run.moves.length} discs` };
  }
  if (run.winner === "draw") {
    return { title: "A draw, the board full", detail: "42 discs" };
  }
  return { title: "You played Drop Four together.", detail: "Played together" };
}
