import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Lock, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { Photo } from "@/components/ui/Photo";
import { presenceLine } from "@/lib/duo";
import { cn } from "@/lib/utils";
import type { DuoParticipant, DuoPresence, DuoRoomId } from "@/types";
import { ROOM_TONES } from "../icons";

interface ActivityShellProps {
  title: string;
  /** The room this plays in; sets the background. */
  room?: DuoRoomId;
  /** Progress through a multi-step activity (1-based). */
  step?: { current: number; total: number };
  /** Shown as a small chip under the header: where the partner is. */
  partner?: { person: DuoParticipant; presence: DuoPresence };
  /** "back" for room hubs (an arrow), "close" for activities (an ×). */
  exit?: "back" | "close";
  exitLabel?: string;
  onClose: () => void;
  children: ReactNode;
}

/** The immersive frame every Duo room and activity plays in: deep, warm, distraction-free. */
export function ActivityShell({
  title,
  room = "questions",
  step,
  partner,
  exit = "close",
  exitLabel = "Back to your Duo",
  onClose,
  children,
}: ActivityShellProps) {
  const ExitIcon = exit === "back" ? ArrowLeft : X;
  return (
    <div className={cn("relative flex min-h-app flex-col overflow-hidden text-white", ROOM_TONES[room].deep)}>
      <header className="relative flex items-center gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          aria-label={exitLabel}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/20"
        >
          <ExitIcon className="h-5 w-5" />
        </button>
        <p className="flex-1 text-center text-[0.75rem] font-semibold uppercase tracking-[0.2em] text-white/65">
          {title}
        </p>
        <span className="w-10 text-right text-xs tabular-nums text-white/55" aria-hidden>
          {step ? `${step.current}/${step.total}` : ""}
        </span>
      </header>
      {partner && <PresenceChip person={partner.person} presence={partner.presence} />}
      {step && (
        <div
          className="relative mx-auto mt-3 flex w-full max-w-md gap-1.5 px-5"
          role="progressbar"
          aria-label={`${title} progress`}
          aria-valuemin={1}
          aria-valuemax={step.total}
          aria-valuenow={step.current}
        >
          {Array.from({ length: step.total }, (_, i) => (
            <span key={i} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
              <span
                className={cn(
                  "block h-full w-full origin-left rounded-full bg-white transition-transform duration-500",
                  i < step.current ? "scale-x-100" : "scale-x-0",
                )}
              />
            </span>
          ))}
        </div>
      )}
      <div className="relative mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </div>
  );
}

/** "Aarushi is in the Games Room": a quiet, honest sign of where the partner is. */
function PresenceChip({ person, presence }: { person: DuoParticipant; presence: DuoPresence }) {
  const here = presence.state === "in_activity" || presence.state === "online";
  return (
    <p
      className="relative mx-auto mt-2 flex items-center gap-1.5 rounded-full bg-white/8 py-1 pl-1 pr-3 text-[0.77rem] text-white/70"
      aria-live="polite"
    >
      <span className="relative">
        <Portrait src={person.photo} label={person.name} size={20} className="ring-0" />
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[hsl(290_28%_16%)]",
            presence.state === "in_activity" ? "bg-gold" : here ? "bg-success" : "bg-white/40",
          )}
          aria-hidden
        />
      </span>
      {presenceLine(presence, person.name)}
    </p>
  );
}

/**
 * 3 · 2 · 1 — the signature Duo reveal. Both answers stay hidden until it ends.
 * With reduced motion it's a brief pause instead.
 */
export function RevealCountdown({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion();
  const [count, setCount] = useState(3);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });

  useEffect(() => {
    if (reduce || count === 0) {
      const timer = window.setTimeout(() => onDoneRef.current(), reduce ? 250 : 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => setCount((n) => n - 1), 420);
    return () => window.clearTimeout(timer);
  }, [count, reduce]);

  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center" role="status" aria-live="assertive">
      <AnimatePresence mode="popLayout">
        {!reduce && count > 0 && (
          <motion.span
            key={count}
            initial={{ opacity: 0, scale: 2.2, rotate: -10 }}
            animate={{ opacity: 1, scale: 1, rotate: -3 }}
            exit={{ opacity: 0, transition: { duration: 0.09 } }}
            transition={{ type: "spring", stiffness: 720, damping: 30 }}
            className="font-display text-[7rem] leading-none text-marigold"
          >
            {count}
          </motion.span>
        )}
      </AnimatePresence>
      <span className="sr-only">Revealing</span>
    </div>
  );
}

/** A small portrait used to show who picked what. */
export function Portrait({
  src,
  label,
  size = 28,
  className,
}: {
  src: string | undefined;
  label: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-block shrink-0 overflow-hidden rounded-full ring-2 ring-white", className)}
      style={{ width: size, height: size }}
    >
      <Photo src={src} alt={label} frameClassName="h-full w-full rounded-full" />
    </span>
  );
}

/**
 * Waiting for the other person's side. If they're in the room, they're
 * answering right now; if not, they'll see it when they open the Duo.
 */
export function WaitingForPartner({
  partner,
  live,
  lockedLabel,
  onBack,
}: {
  partner: DuoParticipant;
  /** They're in this room right now. */
  live: boolean;
  lockedLabel: string;
  onBack?: () => void;
}) {
  return (
    <div className="m-auto flex flex-col items-center text-center" role="status" aria-live="polite">
      <span className="relative flex h-24 w-24 items-center justify-center">
        <span className="animate-ripple absolute inset-0 rounded-full bg-white/20" aria-hidden />
        <span className="animate-ripple absolute inset-0 rounded-full bg-white/15 [animation-delay:1.1s]" aria-hidden />
        <Portrait src={partner.photo} label={partner.name} size={72} />
      </span>
      <p className="mt-5 font-display text-[1.5rem]">
        {live ? `${partner.name} is answering…` : `Waiting for ${partner.name}…`}
      </p>
      <p className="mt-1.5 max-w-xs text-sm text-white/70">
        {live ? "It'll reveal as soon as they lock in." : "They'll see this when they open the Duo."}
      </p>
      <p className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs text-white/75">
        <Lock className="h-3 w-3" aria-hidden /> {lockedLabel}
      </p>
      {onBack && !live && (
        <button
          type="button"
          onClick={onBack}
          className="mt-10 min-h-14 w-64 rounded-full bg-paper text-sm font-semibold text-ink tap"
        >
          Back to your Duo
        </button>
      )}
    </div>
  );
}

/** Both have answered: "Ready?" and one button to reveal together. */
export function ReadyToReveal({
  partner,
  me,
  line,
  counting,
  onReveal,
  onCounted,
}: {
  partner: DuoParticipant;
  me: DuoParticipant;
  line: string;
  counting: boolean;
  onReveal: () => void;
  onCounted: () => void;
}) {
  return (
    <>
      <div className="relative m-auto flex flex-col items-center text-center">
        {counting ? (
          <div className="relative h-40 w-40">
            <RevealCountdown onDone={onCounted} />
          </div>
        ) : (
          <>
            <span className="flex items-center">
              <Portrait src={partner.photo} label={partner.name} size={56} />
              <Portrait src={me.photo} label="You" size={56} className="-ml-3" />
            </span>
            <p className="mt-5 text-sm text-white/70">{line}</p>
            <p className="mt-1 font-display text-[2rem]">Ready?</p>
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onReveal}
        disabled={counting}
        className="min-h-14 w-full rounded-full bg-paper text-sm font-semibold text-ink transition disabled:opacity-0 tap"
      >
        Reveal
      </button>
    </>
  );
}

/** The plan's allowance ran out, in the server's words. */
export interface PlanLimit {
  title: string;
  detail: string;
}

/** Retrying can't help until the week turns over, so this offers the way forward. */
function PlanLimitOffer({ limit, onClose }: { limit: PlanLimit; onClose: () => void }) {
  const navigate = useNavigate();
  return (
    <div className="m-auto flex flex-col items-center px-2 text-center" role="status">
      <p className="font-display text-[1.75rem] leading-tight text-white">{limit.title}</p>
      {limit.detail && <p className="mt-3 max-w-xs text-white/80">{limit.detail}</p>}
      <button
        type="button"
        onClick={() => navigate(ROUTES.plan)}
        className="mt-7 min-h-12 w-full max-w-xs rounded-full bg-primary px-6 text-[1.05rem] font-semibold text-ink tap"
      >
        See plans
      </button>
      <button type="button" onClick={onClose} className="mt-1 min-h-12 px-6 text-[1rem] font-semibold text-white/85 tap">
        Not now
      </button>
    </div>
  );
}

/** Until the server has the run: a quiet line, or what went wrong and a way to try again. */
export function ActivityLoading({
  title,
  room,
  error,
  limit = null,
  loadingLabel = "One moment…",
  onRetry,
  onClose,
}: {
  title: string;
  room: DuoRoomId;
  error: string | null;
  limit?: PlanLimit | null;
  loadingLabel?: string;
  onRetry: () => void;
  onClose: () => void;
}) {
  return (
    <ActivityShell title={title} room={room} onClose={onClose}>
      {limit ? (
        <PlanLimitOffer limit={limit} onClose={onClose} />
      ) : (
      <div className="m-auto flex flex-col items-center text-center" role="status" aria-live="polite">
        <p className="max-w-xs text-white/75">{error ?? loadingLabel}</p>
        {error && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 min-h-12 rounded-full bg-paper px-6 text-sm font-semibold text-ink tap"
          >
            Try again
          </button>
        )}
      </div>
      )}
    </ActivityShell>
  );
}

/** A call that didn't go through, said plainly above the button that made it. */
export function ActivityProblem({ error, limit = null }: { error: string | null; limit?: PlanLimit | null }) {
  const navigate = useNavigate();
  if (!error) return null;
  return (
    <div role="alert" className="mb-3 text-center text-xs text-destructive">
      <p>{error}</p>
      {limit && (
        <button
          type="button"
          onClick={() => navigate(ROUTES.plan)}
          className="mt-1 min-h-11 px-4 text-sm font-semibold text-primary-ink underline underline-offset-4 tap"
        >
          See plans
        </button>
      )}
    </div>
  );
}
