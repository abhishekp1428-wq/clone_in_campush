import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";

/** How long "Profile passed · Undo" stays up. */
const VISIBLE_MS = 4000;

interface PassToastProps {
  /** Bumps each time a new pass should show the toast; null hides it. */
  passKey: number | null;
  message?: string;
  onUndo: () => void;
  onHide: () => void;
}

/**
 * A small, unobtrusive "Profile passed · Undo" pill, riding the card's top edge
 * so it never covers the next person's name or photo details.
 */
export function PassToast({ passKey, message = "Profile passed", onUndo, onHide }: PassToastProps) {
  useEffect(() => {
    if (passKey === null) return;
    const timer = window.setTimeout(onHide, VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [passKey, onHide]);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex -translate-y-1/2 justify-center">
      <AnimatePresence>
        {passKey !== null && (
          <motion.div
            key={passKey}
            initial={{ y: -12, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -8, opacity: 0 }}
            transition={{ duration: 0.2 }}
            role="status"
            className="pointer-events-auto flex items-center gap-1 rounded-full bg-foreground py-1.5 pl-4 pr-1.5 text-background shadow-xl"
          >
            <span className="text-[0.82rem] font-medium">{message}</span>
            <button
              type="button"
              onClick={onUndo}
              className="ml-2 min-h-8 rounded-full bg-background/12 px-3 text-xs font-semibold text-background transition hover:bg-background/20"
            >
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
