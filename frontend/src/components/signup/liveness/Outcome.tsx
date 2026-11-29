import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { Verified } from "@/components/ui/Bits";

// What the check says between the camera and the next step. Every line is
// plain centred text on the board, never a card (DESIGN.md).

const PILL =
  "mt-8 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-8 text-sm font-semibold text-ink transition-[filter] hover:brightness-105 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-ink tap";
const QUIET =
  "mt-8 min-h-12 rounded-full bg-paper px-8 text-sm font-semibold text-ink transition hover:bg-white tap";

function Centre({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center px-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[calc(4rem+env(safe-area-inset-top))] text-center">
      {children}
    </div>
  );
}

/**
 * Only stages that really happen: the phone caught every move, then the
 * server reads the photos, decides and records it in the same call.
 */
export function Processing({ slow }: { slow: boolean }) {
  return (
    <Centre>
      <h1 className="font-display text-3xl leading-tight">Checking it's you</h1>
      <ol className="mt-8 space-y-4 text-left" aria-live="polite">
        <li className="flex items-center gap-3 text-base">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-success text-ink">
            <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
          </span>
          Moves caught
        </li>
        <li className="flex items-center gap-3 text-base">
          <span className="flex h-7 w-7 items-center justify-center rounded-full ring-2 ring-paper/30">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          </span>
          Checking the photos
        </li>
      </ol>
      {/* The line's height is kept while it's empty, so nothing above it
          jumps when it appears. */}
      <p className="mt-6 min-h-[1.3rem] text-sm text-paper/80" role="status">
        {slow ? "Still checking…" : ""}
      </p>
    </Centre>
  );
}

/** The check is waiting on the server's session (local development's skip). */
export function Starting() {
  return (
    <Centre>
      <Loader2 className="h-7 w-7 animate-spin text-paper/80" aria-hidden />
      <p className="mt-4 font-title text-xl" role="status">
        Getting your check ready…
      </p>
    </Centre>
  );
}

export function Passed({ onContinue }: { onContinue: () => void }) {
  const reduce = useReducedMotion();
  return (
    <Centre>
      {/* The Stamp: arrives big, slams flat, sits crooked. */}
      <motion.div
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 2.2, rotate: -14 }}
        animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: -6 }}
        transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 620, damping: 26 }}
      >
        <Verified size={96} decorative className="text-success" />
      </motion.div>
      <h1 className="mt-6 font-display text-3xl leading-tight">Check passed</h1>
      <p className="mt-2 max-w-[30ch] text-pretty text-sm text-paper/80">
        We saw a real person. One more step: your ID card.
      </p>
      <button type="button" onClick={onContinue} className={PILL}>
        Continue <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </Centre>
  );
}

interface TroubleProps {
  title: string;
  body?: string;
  tips?: readonly string[];
  action?: { label: string; onClick: () => void };
  /** For us, when it keeps happening: shown small underneath. */
  detail?: string | null;
  /** Shrikhand for a result; the working-screen title face for a problem. */
  loud?: boolean;
  children?: ReactNode;
}

export function Trouble({ title, body, tips, action, detail, loud = false, children }: TroubleProps) {
  return (
    <Centre>
      <h1 className={loud ? "font-display text-3xl leading-tight" : "font-title text-2xl leading-tight"}>
        {title}
      </h1>
      {body && <p className="mt-3 max-w-[32ch] text-pretty text-sm text-paper/80">{body}</p>}
      {tips && (
        <ul className="mt-6 space-y-2 text-left text-sm text-paper/90">
          {tips.map((tip) => (
            <li key={tip} className="flex gap-2.5">
              <span aria-hidden className="mt-[0.45rem] h-1.5 w-1.5 shrink-0 rounded-full bg-marigold" />
              {tip}
            </li>
          ))}
        </ul>
      )}
      {action && (
        <button type="button" onClick={action.onClick} className={QUIET}>
          {action.label}
        </button>
      )}
      {children}
      {detail && (
        <p className="mt-6 max-w-[34ch] wrap-break-word text-[0.75rem] leading-relaxed text-paper/60">
          If it keeps happening, send us this: {detail}
        </p>
      )}
    </Centre>
  );
}
