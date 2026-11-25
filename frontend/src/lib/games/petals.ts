import type { MomentText } from "@/lib/activities";
import type { PetalsRun } from "@/types";

/** Replaced by the Petals lane with the server's finished word words. */
export function petalsMoment(_run: PetalsRun, _partnerName: string): MomentText {
  return { title: "You played Petals together.", detail: "Played together" };
}
