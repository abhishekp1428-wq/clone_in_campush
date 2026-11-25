import type { MomentText } from "@/lib/activities";
import type { RoughSketchRun } from "@/types";

/** Replaced by the Rough Sketch lane with the server's finished drawing words. */
export function sketchMoment(_run: RoughSketchRun, _partnerName: string): MomentText {
  return { title: "You played Rough Sketch together.", detail: "Played together" };
}
