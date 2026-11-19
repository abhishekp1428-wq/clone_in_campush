import { X } from "lucide-react";
import type { ReactNode } from "react";

interface CheckScreenProps {
  /** "Step 1 of 2 · Get ready" and the like; nothing on the result screens. */
  label?: string;
  /** Leaves the check (the camera is let go on the way out). Left out while a decision is in flight. */
  onClose?: () => void;
  /**
   * Leave the top bar out entirely. AWS's component goes full screen on
   * phones with its own Stop button in that corner, and ours would sit on it.
   */
  bare?: boolean;
  children: ReactNode;
}

/**
 * The check's own screen: the whole height of the phone, nothing scrolls,
 * nothing sits under the status bar or the navigation bar. The camera step
 * lives here instead of inside the sign-up page, which is what let the
 * "Start video check" button fall under Android's navigation bar.
 */
export function CheckScreen({ label, onClose, bare = false, children }: CheckScreenProps) {
  return (
    <div className="relative h-app w-full overflow-hidden bg-ink text-paper">
      <div className="absolute inset-0">{children}</div>
      {!bare && (label || onClose) && (
        <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close the check"
              className="pointer-events-auto flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink text-paper ring-1 ring-paper/20 transition hover:bg-card tap"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          )}
          {label && (
            <p className="rounded-full bg-ink px-3.5 py-1.5 font-title text-[0.85rem] tracking-wide text-paper ring-1 ring-paper/20">
              {label}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
