import type { MomentText } from "@/lib/activities";
import type { TicTacToeRun } from "@/types";

/** Replaced by the Tic-tac-toe lane with the server's finished board words. */
export function tttMoment(_run: TicTacToeRun, _partnerName: string): MomentText {
  return { title: "You played Tic-tac-toe together.", detail: "Played together" };
}
