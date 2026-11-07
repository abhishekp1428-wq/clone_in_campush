import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SelectionFill } from "./SelectionFill";

type PillSize = "sm" | "md" | "lg";

const PILL_SIZES: Record<PillSize, string> = {
  sm: "px-3 py-1.5 text-[0.8rem]",
  md: "px-4 py-2 text-sm",
  lg: "px-5 py-2.5 text-[0.95rem]",
};

interface PillProps {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  className?: string;
  size?: PillSize;
}

/** Rounded toggle chip used for filters and option lists; the fill grows in when chosen. */
export function Pill({
  children,
  active = false,
  onClick,
  className = "",
  size = "md",
}: PillProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "relative isolate inline-flex items-center gap-1.5 overflow-hidden rounded-full border bg-card font-medium transition-all duration-200 tap",
        PILL_SIZES[size],
        active
          ? "text-ink border-primary shadow-sm"
          : "text-foreground/70 border-border hover:border-foreground/30 hover:text-foreground",
        className,
      )}
    >
      <SelectionFill selected={active} />
      {children}
    </button>
  );
}

export type BadgeTone = "default" | "primary" | "gold" | "plum";

const BADGE_TONES: Record<BadgeTone, string> = {
  default: "bg-muted text-foreground",
  primary: "bg-primary text-ink",
  gold: "bg-marigold text-ink",
  plum: "bg-plum text-ink",
};

interface BadgeProps {
  children: ReactNode;
  className?: string;
  tone?: BadgeTone;
}

export function Badge({ children, className = "", tone = "default" }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[0.5rem] px-2.5 py-1 text-[0.85rem] font-semibold odd:-rotate-1 even:rotate-1",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

interface VerifiedIconProps {
  className?: string;
  size?: number;
  /** Hide from screen readers when nearby text already says "verified". */
  decorative?: boolean;
}

const SEAL_PATH =
  "M12 1.5l2.6 1.9 3.2-.3 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.3L12 22.5l-2.6-1.9-3.2.3-1-3L2.6 16l1-3-1-3 2.6-1.9 1-3 3.2.3z";
const CHECK_PATH = "M8.5 12.2l2.3 2.3 4.7-4.7-1.1-1.1-3.6 3.6-1.2-1.2z";

/** Rose verified seal: this student passed the campus verification checks. */
export function Verified({
  className = "",
  size = 14,
  decorative = false,
}: VerifiedIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cn("shrink-0 text-primary", className)}
      {...(decorative
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": "Campus verified" })}
    >
      <path fill="currentColor" d={SEAL_PATH} />
      <path fill="hsl(var(--ink))" d={CHECK_PATH} />
    </svg>
  );
}

/** "✓ Campus verified" — a quiet trust signal, never the headline. */
export function CampusVerified({ className = "" }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <Verified size={14} decorative />
      Campus verified
    </span>
  );
}
