import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { DropFourBoard } from "@/components/duo/games/boards/DropFourBoard";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { dropMoveLine } from "@/lib/games/dropFour";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { initialsOf, turnLine } from "@/lib/games/turns";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import { useApp } from "@/state/useApp";
import type { DropFourRun } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";
import { useSteppedAway, useTurnMove } from "./useTurnMove";

const KIND = "drop_four";

interface SeenRun {
  id: string;
  status: DropFourRun["status"];
}

/** Drop Four reads its board, turn, finish and ownership only from the server's run. */
export function DropFour({ duo, partner, me, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { clock } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const turn = useTurnMove(run, answer);
  const left = useSteppedAway(live, run?.id);
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const [seenRun, setSeenRun] = useState<SeenRun | null>(null);
  const [holdingRun, setHoldingRun] = useState<string | null>(null);

  if (run && seenRun?.id !== run.id) {
    setSeenRun({ id: run.id, status: run.status });
    if (holdingRun !== null) setHoldingRun(null);
  } else if (run && seenRun && seenRun.status !== "completed" && run.status === "completed") {
    setSeenRun({ id: run.id, status: run.status });
    if (!run.ended && !reduce) setHoldingRun(run.id);
  } else if (run && seenRun && seenRun.status !== run.status) {
    setSeenRun({ id: run.id, status: run.status });
  }

  const holding = Boolean(run && !run.ended && holdingRun === run.id);
  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => setHoldingRun(null), FINISH_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [holding]);

  const tap = useRef(turn.tap);
  tap.current = turn.tap;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const activate = useCallback((column: number) => {
    if (busyRef.current) return;
    void tap.current(column);
  }, []);

  const shell = (children: ReactNode, hasRun = false, announcement = "") => (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={hasRun && run && run.status !== "completed" ? { onEnd: leave } : undefined}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {children}
    </GameShell>
  );

  if (!run) {
    return shell(
      <div className="flex min-w-0 flex-1 flex-col [&>*]:min-w-0 [&>*]:w-full">
        <RunOpening error={error} limit={limit} onRetry={restart} />
      </div>,
    );
  }

  const over = run.status === "completed";
  const phase = !over || holding ? "play" : run.ended ? "ended" : "finish";
  const status = turnLine(run, { partnerName: partner.name, live, left, now: clock });
  const latest = turn.latest ? dropMoveLine(turn.latest, partner.name) : "";
  const finish = run.ended || run.winner === null ? null : scoredFinish(KIND, run.winner, null, partner.name);
  const finishWords = finish?.heading ?? (run.winner === null ? "" : finishHeading(run.winner, partner.name));
  const announcement =
    phase === "ended"
      ? GAME_ENDED
      : phase === "finish"
        ? [latest, finishWords].filter(Boolean).join(" ")
        : phase === "play"
          ? latest
          : "";
  const canPlay = phase === "play" && !over && run.turn === "me";
  const initials = initialsOf(me.name, partner.name);
  const legend = <Legend mine={initials.mine} partnerName={partner.name} theirs={initials.theirs} />;
  const board = (
    <DropFourBoard
      run={run}
      myName={me.name}
      partnerName={partner.name}
      reduce={reduce}
      picked={phase === "play" ? turn.picked : null}
      canPlay={canPlay}
      onActivate={activate}
    />
  );

  return shell(
    <div className="flex flex-1 flex-col">
      {phase === "finish" || phase === "ended" ? (
        <GameFinish
          finish={finish}
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(starterFor(run, partner.name))}
          onDone={onClose}
          top={legend}
        >
          <DropFourBoard
            run={run}
            myName={me.name}
            partnerName={partner.name}
            reduce={reduce}
            picked={null}
            canPlay={false}
            compact
            onActivate={() => undefined}
          />
        </GameFinish>
      ) : (
        <>
          {legend}
          {board}
          <p className="mx-5 mt-[18px] min-h-[3.25rem] text-balance text-center">
            {status.heading && (
              <span
                className={cn(
                  "block font-title text-[1.0625rem] leading-snug",
                  run.turn === "me" && "text-primary-ink",
                )}
              >
                {status.heading}
              </span>
            )}
            {status.detail && (
              <span className="mt-1.5 flex items-center justify-center gap-[7px] text-[0.875rem] text-muted-foreground">
                <i
                  aria-hidden
                  className={cn("h-2 w-2 shrink-0 rounded-full", live ? "bg-success" : "bg-muted-foreground")}
                />
                {status.detail}
              </span>
            )}
          </p>
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
            <button
              type="button"
              onClick={() => void turn.play()}
              disabled={!canPlay || turn.picked === null || busy}
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
            >
              Drop it
            </button>
          </div>
        </>
      )}
    </div>,
    true,
    announcement,
  );
}

function Legend({ mine, partnerName, theirs }: { mine: string; partnerName: string; theirs: string }) {
  return (
    <div role="group" aria-label="Players" className="mx-5 mt-1.5 flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2 font-shout text-[1.25rem] text-primary-ink">
        <span>You</span>
        {mine !== "You" && <b>{mine}</b>}
      </span>
      <span className="flex min-w-0 items-center gap-2 font-shout text-[1.25rem] text-foreground">
        <span className="truncate">{partnerName}</span>
        <b>{theirs}</b>
      </span>
    </div>
  );
}
