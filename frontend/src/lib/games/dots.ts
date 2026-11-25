import type { MomentText } from "@/lib/activities";
import type { DotsAndBoxesRun } from "@/types";

/** Replaced by the Dots & Boxes lane with the server's finished board words. */
export function dotsMoment(_run: DotsAndBoxesRun, _partnerName: string): MomentText {
  return { title: "You played Dots & Boxes together.", detail: "Played together" };
}
