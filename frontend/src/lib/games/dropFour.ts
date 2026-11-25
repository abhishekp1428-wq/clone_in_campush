import type { MomentText } from "@/lib/activities";
import type { DropFourRun } from "@/types";

/** Replaced by the Drop Four lane with the server's finished board words. */
export function dropFourMoment(_run: DropFourRun, _partnerName: string): MomentText {
  return { title: "You played Drop Four together.", detail: "Played together" };
}
