import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { TicTacToeBoard } from "@/components/duo/games/boards/TicTacToeBoard";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { useApp } from "@/state/useApp";
import { starterFor } from "@/state/duo/activities";
import { markLine, tttMoveLine } from "@/lib/games/ttt";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { turnLine } from "@/lib/games/turns";
import type { TicTacToeRun } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening, TurnLine } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";
import { useSteppedAway, useTurnMove } from "./useTurnMove";

const KIND = "tic_tac_toe";

interface SeenRun {
  id: string;
  status: TicTacToeRun["status"];
}

/** Tic-tac-toe: the server owns every mark and result; the screen only previews a pick. */
export function TicTacToe({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { clock } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const turn = useTurnMove(run, answer);
  const left = useSteppedAway(live, run?.id);
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const [seenRun, setSeenRun] = useState<SeenRun | null>(null);
  const [holdingRun, setHoldingRun] = useState<string | null>(null);
  // The run whose finish was held on screen: its last move was already read out.
  const [heldRun, setHeldRun] = useState<string | null>(null);

  // Only a run that was open on this screen gets the live finish hold. An
  // unseen/reloaded finish starts at its server result without replaying it.
  if (run && seenRun?.id !== run.id) {
    setSeenRun({ id: run.id, status: run.status });
    if (holdingRun !== null) setHoldingRun(null);
  } else if (run && seenRun && seenRun.status !== "completed" && run.status === "completed") {
    setSeenRun({ id: run.id, status: run.status });
    if (!run.ended && !reduce) {
      setHoldingRun(run.id);
      setHeldRun(run.id);
    }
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
  // While a move sends the targets stay as they are (no flicker to disabled); a tap does nothing.
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const activate = useCallback((at: number) => {
    if (busyRef.current) return;
    void tap.current(at);
  }, []);
  const noAction = useCallback(() => undefined, []);

  const shell = (children: ReactNode, hasRun = false, announcement = "") => (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={hasRun && run && run.status !== "completed" ? { onEnd: leave } : undefined}
      aside={run ? markLine(run.mark) : undefined}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {children}
    </GameShell>
  );

  if (!run)
    return shell(
      <div className="flex min-w-0 flex-1 flex-col [&>*]:min-w-0 [&>*]:w-full">
        <RunOpening error={error} limit={limit} onRetry={restart} />
      </div>,
    );

  const over = run.status === "completed";
  const phase = !over || holding ? "play" : run.ended ? "ended" : "finish";
  const status = turnLine(run, { partnerName: partner.name, live, left, now: clock });
  const latest = turn.latest ? tttMoveLine(turn.latest, run.mark, partner.name) : "";
  const finish = run.ended || run.winner === null ? null : scoredFinish(KIND, run.winner, null, partner.name);
  const finishWords = finish?.heading ?? (run.winner === null ? "" : finishHeading(run.winner, partner.name));
  const announcement =
    phase === "ended"
      ? GAME_ENDED
      : phase === "finish"
        ? [heldRun === run.id ? "" : latest, finishWords].filter(Boolean).join(" ")
        : phase === "play"
          ? latest
          : "";
  const legend = <Legend mark={run.mark} partnerName={partner.name} />;
  const canPlay = phase === "play" && run.status !== "completed" && run.turn === "me";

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
          <TicTacToeBoard run={run} partnerName={partner.name} picked={null} canPlay={false} compact onActivate={noAction} />
        </GameFinish>
      ) : (
        <>
          {legend}
          <TicTacToeBoard
            run={run}
            partnerName={partner.name}
            picked={turn.picked}
            canPlay={canPlay}
            onActivate={activate}
          />
          <TurnLine heading={status.heading} detail={status.detail} mine={run.turn === "me"} live={live} />
          <div className="mt-auto px-4 pt-6">
            <Problem error={error} />
            <button
              type="button"
              onClick={() => void turn.play()}
              disabled={!canPlay || turn.picked === null || busy}
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
            >
              Play here
            </button>
          </div>
        </>
      )}
    </div>,
    true,
    announcement,
  );
}

function Legend({ mark, partnerName }: { mark: TicTacToeRun["mark"]; partnerName: string }) {
  const theirs = mark === "x" ? "O" : "X";
  const layout = useNarrowerThanText<HTMLDivElement>(17);
  return (
    <div
      ref={layout.ref}
      role="group"
      aria-label="Players"
      data-narrow={layout.narrow || undefined}
      className={cn(
        "group/legend mx-auto mt-1.5 flex w-full max-w-[20rem] items-baseline justify-center gap-5 px-5 font-shout text-[1.125rem]",
        layout.narrow && "flex-col items-center gap-1.5",
      )}
    >
      <span className="flex shrink-0 items-baseline gap-1.5 text-primary-ink">
        You <b className="text-[1.9rem] leading-none">{mark.toUpperCase()}</b>
      </span>
      <span
        className={cn(
          "flex min-w-0 max-w-[45%] items-baseline gap-1.5 text-foreground",
          layout.narrow && "w-full max-w-full flex-col items-center gap-0",
        )}
      >
        <span className={cn("min-w-0", layout.narrow ? "w-full text-center text-[1rem] whitespace-normal" : "truncate")}>
          {partnerName}
        </span>{" "}
        <b className="shrink-0 text-[1.9rem] leading-none">{theirs}</b>
      </span>
    </div>
  );
}
