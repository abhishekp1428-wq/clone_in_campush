import { readStoredJson, STORAGE_KEYS, tryWriteStoredJson } from "@/services/storage";

/** A phone that reloaded itself this recently is not reloaded again: whatever failed now, a new build wasn't the cure. */
const ONCE_PER_MS = 60_000;

/**
 * Reloads the app when a screen's code can't be fetched because a deploy has
 * removed it: the listener for `vite:preloadError`, set up once in main.tsx. The
 * installed app loads the live site, and a phone that opened it before a deploy
 * still runs the old build, which asks for files by names that no longer exist. A
 * reload brings the new build.
 *
 * Once, never in a loop: a reload within the last minute, or storage that can't
 * remember it, means no second one. And not offline, where a reload would only
 * swap the screen for the browser's own error page: the screen says it couldn't
 * load, and offers Try again.
 */
export function reloadForNewBuild(): void {
  if (!navigator.onLine) return;
  const last = readStoredJson(STORAGE_KEYS.reloadedForNewBuildAt);
  if (typeof last === "number" && Date.now() - last < ONCE_PER_MS) return;
  if (!tryWriteStoredJson(STORAGE_KEYS.reloadedForNewBuildAt, Date.now())) return;
  window.location.reload();
}
