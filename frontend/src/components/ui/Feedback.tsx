import { motion } from "framer-motion";
import { CircleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={cn("shimmer rounded-xl", className)} />;
}

/** Placeholder shaped like a Discover card. */
export function ProfileCardSkeleton() {
  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-[1.75rem] bg-card"
      role="status"
      aria-label="Loading profiles"
    >
      <Skeleton className="absolute inset-0 h-full w-full rounded-[1.75rem]" />
      <div className="absolute inset-x-0 bottom-0 p-5">
        <Skeleton className="h-6 w-36 rounded-full" />
        <Skeleton className="mt-2.5 h-3.5 w-52 rounded-full" />
        <Skeleton className="mt-2 h-3 w-24 rounded-full" />
        <div className="mt-4 flex gap-2">
          <Skeleton className="h-7 w-20 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
        </div>
      </div>
    </div>
  );
}

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, body, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center px-8 py-16 animate-float-up">
      {Icon && (
        <span className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-plum">
          <Icon className="h-7 w-7" />
        </span>
      )}
      <h3 className="font-display text-xl text-foreground">{title}</h3>
      {body && (
        <p className="mt-2 max-w-xs text-sm text-muted-foreground">{body}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}


interface InlineErrorProps {
  /** What went wrong, in a few words. */
  title: string;
  /** What to do about it, if there's something to say. */
  detail?: string;
  className?: string;
}

/**
 * An error that belongs to the field above it: a line of text, not a box.
 *
 * Errors here used to sit in a tinted, rounded panel, which made a typo in an
 * email address look as heavy as the screen's own content and pushed the
 * button below it down by a card's height. Plain text under the input reads as
 * a note about that input, which is what it is.
 *
 * `role="alert"` so a screen reader announces it when it appears; it animates
 * in, but only by a few pixels — the global MotionConfig honours reduced motion.
 */
export function InlineError({ title, detail, className }: InlineErrorProps) {
  return (
    <motion.p
      role="alert"
      initial={{ opacity: 0, y: -3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={cn("flex items-start gap-1.5 text-[0.8rem] leading-snug", className)}
    >
      <CircleAlert className="mt-[0.15em] h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden />
      <span>
        <span className="font-medium text-destructive">{title}</span>
        {detail && <span className="text-muted-foreground"> {detail}</span>}
      </span>
    </motion.p>
  );
}

interface PageErrorProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

/**
 * A whole screen's content failed to load: centred text and a way to try again.
 *
 * No card. The screen is otherwise empty, so a box around one sentence only
 * adds a border to look at; the sentence and the action are the whole message.
 */
export function PageError({ message, onRetry, className }: PageErrorProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-center px-8 py-14 text-center", className)}>
      <p className="max-w-xs text-sm text-muted-foreground">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 text-sm font-semibold text-primary-ink underline underline-offset-4 transition hover:opacity-80 tap"
        >
          Try again
        </button>
      )}
    </div>
  );
}
