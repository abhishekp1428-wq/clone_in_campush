/*
 * Ruling 31: a game opened again after it finished without you watching (the
 * other person's last answer landed while you were away, or you left before
 * the end) shows its finish first. Which finishes this device has shown is a
 * convenience kept on the device, never a result: the run and its winner are
 * the server's.
 */
import { latestRun } from "@/lib/duo";
import { openRun } from "@/lib/games/catalogue";
import {
  finishSeenKey,
  finishSeenKeys,
  readStoredJson,
  removeStored,
  tryWriteStoredJson,
} from "@/services/storage";
import { isEndedRun } from "@/state/duo/activities";
import type { ActivityKind, Duo, DuoActivityRun } from "@/types";

/** How many shown finishes the device remembers; the oldest beyond this are forgotten. */
export const FINISHES_KEPT = 200;

// Shown in this session, kept in memory as well: with storage that refuses
// (private mode, full) a finish still shows once a session, not every time.
const shownHere = new Set<string>();

/** The games whose screens finish on a finished run: the final board or sheet, and the way on. */
const FINISHING: ReadonlySet<ActivityKind> = new Set<ActivityKind>([
  "this_or_that",
  "who_more_likely",
  "never_have_i_ever",
  "name_place_animal_thing",
  "book_cricket",
  "tic_tac_toe",
  "dots_and_boxes",
  "petals",
  "rough_sketch",
  "chess",
  "ludo",
  "quiz_battle",
  "word_battle",
  "who_more_likely_after_dark",
  "never_have_i_ever_after_dark",
  "truth_or_dare",
  "swim_team",
]);

/**
 * The run finished with a finish to show: played to its end, not ended early. (A
 * This or That from before it was one hand was revealed as it went: there's
 * nothing left to show.)
 */
export function hasFinish(run: DuoActivityRun): boolean {
  if (run.kind === "this_or_that" && !run.hand) return false;
  return run.status === "completed" && FINISHING.has(run.kind) && !isEndedRun(run);
}

/** This device has shown the finish of run `runId`. */
export function finishSeen(runId: string): boolean {
  return shownHere.has(runId) || typeof readStoredJson(finishSeenKey(runId)) === "number";
}

/** Records that run `runId`'s finish has been shown here, keeping only the latest FINISHES_KEPT. */
export function markFinishSeen(runId: string, now: number = Date.now()): void {
  if (shownHere.has(runId)) return;
  shownHere.add(runId);
  const key = finishSeenKey(runId);
  if (!tryWriteStoredJson(key, now)) return;
  const others = finishSeenKeys().filter((other) => other !== key);
  const extra = others.length + 1 - FINISHES_KEPT;
  if (extra <= 0) return;
  // Oldest first; anything unreadable goes before them.
  const when = (stored: unknown) => (typeof stored === "number" ? stored : -Infinity);
  others
    .map((other) => ({ key: other, at: when(readStoredJson(other)) }))
    .sort((a, b) => a.at - b.at)
    .slice(0, extra)
    .forEach(({ key: old }) => removeStored(old));
}

/** The game's latest run, when it finished with a finish this device hasn't shown yet. */
export function unseenFinish(duo: Duo, kind: ActivityKind): DuoActivityRun | undefined {
  const run = latestRun(duo, kind);
  return run && hasFinish(run) && !finishSeen(run.id) ? run : undefined;
}

/**
 * Whether opening game `kind` now lands on its cover: nothing under way (that
 * opens straight into play) and no finish waiting to be seen (that opens on
 * the finish). Only a cover has a place for a drawing lifted from a row.
 */
export function opensOnCover(duo: Duo, kind: ActivityKind): boolean {
  return openRun(duo, kind) === undefined && unseenFinish(duo, kind) === undefined;
}
