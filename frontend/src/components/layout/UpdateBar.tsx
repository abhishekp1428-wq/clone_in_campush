import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowUpCircle, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { LATEST_APK_VERSION_NAME } from "@/config/app";
import { appUpdateWaiting, downloadLatestApp } from "@/lib/appVersion";
import { SPRING } from "@/lib/motion";
import { readStoredJson, STORAGE_KEYS, tryWriteStoredJson } from "@/services/storage";

/** How long "not now" lasts before the offer comes back. */
const QUIET_FOR_MS = 24 * 60 * 60 * 1000;

function offerIsQuiet(now: number): boolean {
  const until = readStoredJson(STORAGE_KEYS.updateOfferedAgainAt);
  return typeof until === "number" && now < until;
}

/**
 * The one thing a deploy can't fix by itself: the app shell around the site.
 *
 * Everything else reaches a phone the moment it's deployed, because the app
 * loads this site rather than carrying a copy of it. A new APK is only needed
 * when something native changes, which is rare — and because Campus Crush
 * isn't on the Play Store, nothing would otherwise tell a student their shell
 * had been left behind.
 *
 * It sits above the tabs rather than at the top, where a game invitation
 * appears and has sixty seconds to be answered. An update has no deadline, so
 * it gives way: quiet, dismissible, and gone for a day when waved off.
 */
export function UpdateBar() {
  const reduce = useReducedMotion();
  const [showing, setShowing] = useState(false);

  const look = useCallback(() => {
    setShowing(appUpdateWaiting() && !offerIsQuiet(Date.now()));
  }, []);

  useEffect(() => {
    look();
    // Someone who leaves the app to install it comes back to a shell that is
    // either new (nothing to offer) or unchanged (still worth offering).
    const onReturn = () => {
      if (document.visibilityState === "visible") look();
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [look]);

  const notNow = () => {
    tryWriteStoredJson(STORAGE_KEYS.updateOfferedAgainAt, Date.now() + QUIET_FOR_MS);
    setShowing(false);
  };

  return (
    <AnimatePresence>
      {showing && (
        <motion.aside
          role="status"
          aria-label="A newer Campus Crush is available"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8, transition: { duration: 0.16 } }}
          transition={SPRING.sheet}
          // Clears the floating nav (bottom-3 plus its own height), so the two
          // never overlap and neither covers the page.
          className="fixed inset-x-3 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-3 rounded-[1.4rem] bg-popover p-3 ring-1 ring-border card-shadow"
        >
          <ArrowUpCircle className="h-6 w-6 shrink-0 text-primary-ink" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              Campus Crush {LATEST_APK_VERSION_NAME} is ready
            </span>
            {/* truncate: on a narrow phone the button and the × leave this
                column about two hundred pixels, and a second line would push
                the bar into the page. */}
            <span className="block truncate text-xs text-muted-foreground">
              You stay signed in.
            </span>
          </span>
          <button
            type="button"
            onClick={downloadLatestApp}
            className="min-h-10 shrink-0 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground tap"
          >
            Update
          </button>
          <button
            type="button"
            onClick={notNow}
            aria-label="Not now"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted tap"
          >
            <X className="h-4 w-4" />
          </button>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
