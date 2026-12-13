import { readStoredJson, STORAGE_KEYS, tryWriteStoredJson } from "@/services/storage";

/** A phone that reloaded itself this recently is not reloaded again: whatever failed now, a new build wasn't the cure. */
const ONCE_PER_MS = 60_000;

const ENTRY_SCRIPT = 'script[type="module"][src]';

const entryOf = (page: ParentNode) => page.querySelector(ENTRY_SCRIPT)?.getAttribute("src") ?? null;

/** The entry script of the build the site serves now, or null if the front page can't be read as the app's. */
async function servedEntry(): Promise<string | null> {
  try {
    const response = await fetch("/", { cache: "no-store" });
    if (!response.ok) return null;
    return entryOf(new DOMParser().parseFromString(await response.text(), "text/html"));
  } catch {
    return null;
  }
}

async function check(): Promise<void> {
  if (!navigator.onLine) return;
  const last = readStoredJson(STORAGE_KEYS.reloadedForNewBuildAt);
  if (typeof last === "number" && Date.now() - last < ONCE_PER_MS) return;
  const served = await servedEntry();
  if (served === null || served === entryOf(document)) return;
  if (!tryWriteStoredJson(STORAGE_KEYS.reloadedForNewBuildAt, Date.now())) return;
  window.location.reload();
}

let checking: Promise<void> | null = null;

/**
 * Reloads the app when a file it asked for is missing because a deploy replaced
 * the build: the listener for `vite:preloadError`, set up once in main.tsx. The
 * installed app loads the live site, and a phone that opened it before a deploy
 * still runs the old build, which asks for files by names that may no longer
 * exist. A reload brings the new build.
 *
 * The event also fires when a file the app fetches in the background (the Duo's
 * screens, a question deck, hls.js) fails on a bad connection, and a reload then
 * would wipe whatever the student is doing for nothing. So it first asks the site
 * which build it serves (the front page, never from the browser's memory) and
 * reloads only if that isn't the one running; otherwise the failed screen's own
 * Try again, or the deck's, is the way on.
 *
 * Once, never in a loop: a reload within the last minute, or storage that can't
 * remember it, means no second one. Failures that arrive together are one check.
 * And not offline, where a reload would only swap the screen for the browser's
 * own error page.
 */
export function reloadForNewBuild(): Promise<void> {
  checking ??= check().finally(() => {
    checking = null;
  });
  return checking;
}
