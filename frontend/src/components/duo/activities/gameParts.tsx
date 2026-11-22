/*
 * Small parts the Duo's game screens share: your pen, the line that says a
 * call failed, the screen while a game opens, and how a game ends. (The hooks
 * they share are in gameHooks.ts.)
 */
import { motion } from "framer-motion";
import { memo, type ReactNode, startTransition, useEffect, useState } from "react";
import { GameLoading } from "@/components/duo/games/GameShell";
import { ResultStub } from "@/components/duo/games/ResultStub";
import { ACTIVITIES } from "@/config/activities";
import { formatShortDate } from "@/lib/date";
import { finishHeading, scoreFor } from "@/lib/games/results";
import { INK } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { ActivityKind, Participant } from "@/types";
import type { PlanLimit } from "./ActivityShell";
import { markFinishSeen } from "./finishSeen";

/** Your pen: what you circle, in rani. */
export const PEN_MINE = "hsl(var(--primary))";

/** A game's full-width action pill. */
export const PILL = "flex min-h-12 w-full items-center justify-center gap-2 rounded-full font-title text-[0.969rem]";

/** What a game ended early says: it leaves no result. */
export const GAME_ENDED = "This game was ended. It won't count.";

/** Under a game's stub: where the result goes. */
export const KEPT = "Kept in your Duo.";

/** A display line that wraps between words only, at any text size (a single word too long for the line still breaks). */
export const WRAP_WORDS = "[overflow-wrap:break-word] [word-break:normal]";

const NBSP = "\u00a0";

/** The message from a call that failed: plain centred text beside the action it belongs to. */
export function Problem({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mb-3 text-center text-sm">
      {error}
    </p>
  ) : null;
}

/**
 * The board before the run is there: opening it, or why it couldn't open. A
 * spent plan allowance is said in the server's words, with no retry (it can't
 * help until the week turns over); anything else offers Try again.
 */
export function RunOpening({
  error,
  limit,
  onRetry,
}: {
  error: string | null;
  limit: PlanLimit | null;
  onRetry: () => void;
}) {
  if (!error) return <GameLoading label="Opening the game…" />;
  return (
    <div className="m-auto flex flex-col items-center px-8 text-center">
      <p role="alert">{limit ? limit.title : error}</p>
      {limit?.detail && <p className="mt-1 text-sm text-muted-foreground">{limit.detail}</p>}
      {!limit && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-inset ring-border"
        >
          Try again
        </button>
      )}
    </div>
  );
}

interface GameFinishProps {
  kind: ActivityKind;
  /** The run it finishes: once it's on screen, this device has seen it (Ruling 31). */
  runId: string;
  /** The server's result; null for a game that was ended early. */
  winner: Participant | "draw" | null;
  /** The server's score, the viewer's first. */
  score: { mine: number; theirs: number };
  /** When it finished (epoch ms), for the stub's day. */
  at: number;
  partnerName: string;
  error: string | null;
  reduce: boolean;
  /** Rematch: the next game of this kind. */
  onAgain: () => void;
  /** Talk about it: the chat, with the game's starter in the draft when it has one. */
  onTalk: () => void;
  /** Back to games. */
  onDone: () => void;
  /** Above the heading: the game's own tally, say. */
  top?: ReactNode;
  /** Between the heading and the stub: how it ended (the last pair, the totals). */
  children?: ReactNode;
}

/** The ways on from a finish (Ruling 34): Rematch, Talk about it, Back to games. */
export function FinishActions({
  error,
  onAgain,
  onTalk,
  onDone,
}: {
  error: string | null;
  onAgain: () => void;
  onTalk: () => void;
  onDone: () => void;
}) {
  return (
    <div className="mt-auto px-4 pt-6">
      <Problem error={error} />
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onAgain} className={cn(PILL, "bg-primary text-ink tap")}>
          Rematch
        </button>
        <button
          type="button"
          onClick={onTalk}
          className={cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card")}
        >
          Talk about it
        </button>
        <button type="button" onClick={onDone} className={cn(PILL, "transition-colors hover:bg-card")}>
          Back to games
        </button>
      </div>
    </div>
  );
}

/**
 * The gold stub and where it goes. It changes only with the result, so a
 * re-render of the screen skips it; and it words its own day, so the date
 * formatting (the costliest part of the finish, the first time) runs in the
 * render after the heading's, never in it.
 */
const FinishStub = memo(function FinishStub({ title, line, at }: { title: string; line: string; at: number }) {
  // The score and the day each stay in one piece when the line wraps ("110 to 90", never "110 / to 90").
  const day = formatShortDate(at).replace(/ /g, NBSP);
  return (
    <div className="mt-7 flex flex-col items-center px-4">
      <ResultStub title={title} line={`${line}${NBSP}· ${day}`} tone="gold" />
      <p className="mt-4 text-center text-[0.8125rem] text-muted-foreground">{KEPT}</p>
    </div>
  );
});

/**
 * How a game ends, the same in every game: who takes it, the gold stub it
 * leaves (the server's score, winner's first, and the day), "Kept in your
 * Duo.", then Rematch, Talk about it and Back to games. A game that was ended
 * early says it won't count, and leaves no stub. Laid straight into the
 * screen's column; the screen keeps its own live region.
 */
export function GameFinish({
  kind,
  runId,
  winner,
  score,
  at,
  partnerName,
  error,
  reduce,
  onAgain,
  onTalk,
  onDone,
  top,
  children,
}: GameFinishProps) {
  // An ended game has no finish to come back to.
  useEffect(() => {
    if (winner !== null) markFinishSeen(runId);
  }, [runId, winner]);

  // The stub comes in the render after the heading's, so the finish's first frame is lighter.
  const [stubbed, setStubbed] = useState(false);
  useEffect(() => startTransition(() => setStubbed(true)), []);

  const actions = <FinishActions error={error} onAgain={onAgain} onTalk={onTalk} onDone={onDone} />;

  if (winner === null) {
    return (
      <>
        {/* The screen's live region says it. */}
        <p aria-hidden className="m-auto px-8 text-center">
          {GAME_ENDED}
        </p>
        {actions}
      </>
    );
  }

  const heading = finishHeading(winner, partnerName);
  return (
    <>
      {top}
      <motion.h1
        key={heading}
        initial={reduce ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={INK}
        className={cn(
          "mx-5 mt-[26px] text-balance text-center font-display text-[clamp(28px,10vw,2.3rem)] leading-[1.05]",
          WRAP_WORDS,
        )}
      >
        {heading}
      </motion.h1>
      {children}
      {stubbed && (
        <FinishStub
          title={winner === "draw" ? "A draw" : winner === "me" ? "You won" : `${partnerName} won`}
          line={`${ACTIVITIES[kind].title} · ${scoreFor(kind, score, winner).replace(/ /g, NBSP)}`}
          at={at}
        />
      )}
      {actions}
    </>
  );
}
