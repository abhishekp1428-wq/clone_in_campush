import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { useScrollLock } from "@/hooks/useScrollLock";
import { SPRING } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Heading shown at the top of the sheet; also its accessible name. */
  title?: ReactNode;
  /** Accessible name when there is no visible title. */
  label?: string;
  children: ReactNode;
  /** Pinned below the scrolling content (e.g. primary actions). */
  footer?: ReactNode;
  className?: string;
  /** Hide the close button (e.g. a confirmation with explicit choices). */
  hideClose?: boolean;
}

/**
 * The app's mobile bottom sheet: backdrop, spring entrance, Escape to close,
 * focus moved into the sheet and returned afterwards. Content scrolls; the
 * footer stays above the home indicator.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  label,
  children,
  footer,
  className,
  hideClose = false,
}: BottomSheetProps) {
  const reduce = useReducedMotion();
  const titleId = useId();
  useScrollLock(open);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-end justify-center"
        >
          {/* A plain dim (no backdrop blur, which re-renders under the moving sheet);
              touch-none stops drags on it from scrolling the page behind. */}
          <div
            className="absolute inset-0 touch-none bg-foreground/45"
            onClick={onClose}
            aria-hidden
          />
          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-label={title ? undefined : label}
            initial={reduce ? { opacity: 0 } : { y: "100%" }}
            animate={reduce ? { opacity: 1 } : { y: 0 }}
            exit={reduce ? { opacity: 0 } : { y: "100%" }}
            transition={reduce ? { duration: 0.15 } : SPRING.sheet}
            style={{ willChange: "transform" }}
            className={cn(
              "relative z-10 flex max-h-app-92 w-full max-w-md flex-col rounded-t-[1.75rem] bg-background shadow-2xl outline-none",
              className,
            )}
          >
            <span
              className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/15"
              aria-hidden
            />
            {(title || !hideClose) && (
              <div className="flex shrink-0 items-start justify-between gap-3 px-5 pt-3">
                {title ? (
                  <h2 id={titleId} className="pt-1 font-display text-xl leading-tight">
                    {title}
                  </h2>
                ) : (
                  <span />
                )}
                {!hideClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close"
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-card ring-1 ring-border transition hover:bg-muted tap"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
            <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-3">
              {children}
            </div>
            {footer && (
              <div className="shrink-0 border-t border-border bg-background px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
                {footer}
              </div>
            )}
            {!footer && <div className="h-[env(safe-area-inset-bottom)] shrink-0" />}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
