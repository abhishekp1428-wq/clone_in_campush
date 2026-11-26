import { useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Photo } from "@/components/ui/Photo";
import { DotsBoard } from "@/components/duo/games/boards/DotsBoard";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { useNarrowerThanText } from "@/hooks/useNarrowerThanText";
import { dotsMoveLine, dotsTurnLine } from "@/lib/games/dots";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { FINISH_HOLD_MS } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import { useApp } from "@/state/useApp";
import type { DotsAndBoxesRun, DotsMove, TurnMove } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";
import { useSteppedAway, useTurnMove } from "./useTurnMove";

const KIND = "dots_and_boxes";

interface SeenRun {
  id: string;
  status: DotsAndBoxesRun["status"];
}

function isDotsMove(move: TurnMove | null): move is DotsMove {
  if (!move || !("closed" in move)) return false;
  const closed: unknown = move.closed;
  return Array.isArray(closed) && closed.every((box: unknown) => typeof box === "number");
}

/** Dots & Boxes: only the server's lines, boxes, score and winner are shown. */
export function DotsAndBoxes({ duo, partner, me, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { clock } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const turn = useTurnMove(run, answer);
  const left = useSteppedAway(live, run?.id);
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const [seenRun, setSeenRun] = useState<SeenRun | null>(null);
  const [holdingRun, setHoldingRun] = useState<string | null>(null);

  // Only a run that was open on this screen gets the live finish hold. An
  // unseen/reloaded finish starts at its server result without replaying it.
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
  const activate = useCallback((at: number) => void tap.current(at), []);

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

  if (!run)
    return shell(
      <div className="flex min-w-0 flex-1 flex-col [&>*]:min-w-0 [&>*]:w-full">
        <RunOpening error={error} limit={limit} onRetry={restart} />
      </div>,
    );

  const over = run.status === "completed";
  const phase = !over || holding ? "play" : run.ended ? "ended" : "finish";
  const status = dotsTurnLine(run, { partnerName: partner.name, live, left, now: clock });
  const latestMove = isDotsMove(turn.latest) ? turn.latest : null;
  const latest = latestMove ? dotsMoveLine(latestMove, partner.name, run.status === "completed") : "";
  const finish = run.ended || run.winner === null ? null : scoredFinish(KIND, run.winner, run.score, partner.name);
  const finishWords = finish?.heading ?? (run.winner === null ? "" : finishHeading(run.winner, partner.name));
  const announcement =
    phase === "ended"
      ? GAME_ENDED
      : phase === "finish"
        ? [latest, finishWords].filter(Boolean).join(" ")
        : phase === "play"
          ? latest
          : "";
  const canPlay = phase === "play" && run.status !== "completed" && run.turn === "me" && !busy;
  const board = (
    <DotsBoard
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
          top={<VsBlock run={run} me={me} partner={partner} />}
        >
          <DotsBoard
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
          <VsBlock run={run} me={me} partner={partner} />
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
              disabled={!canPlay || turn.picked === null}
              className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}
            >
              Draw this line
            </button>
          </div>
        </>
      )}
    </div>,
    true,
    announcement,
  );
}

function VsBlock({
  run,
  me,
  partner,
}: {
  run: DotsAndBoxesRun;
  me: ActivityScreenProps["me"];
  partner: ActivityScreenProps["partner"];
}) {
  const layout = useNarrowerThanText<HTMLDivElement>(17);
  return (
    <div
      ref={layout.ref}
      role="group"
      aria-label="Score"
      data-narrow={layout.narrow || undefined}
      className="group/vs mx-5 mt-1.5 flex items-center justify-between gap-3"
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="group-data-[narrow]/vs:hidden h-[34px] w-[34px] shrink-0 rounded-full outline outline-[1.5px] outline-offset-2 outline-border">
          <Photo src={me.photo} alt={me.name} frameClassName="h-full w-full rounded-full" />
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="font-shout text-[1.6rem] leading-none tabular-nums text-primary-ink">{run.score.mine}</b>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">You</span>
        </span>
      </div>
      <span aria-hidden className="shrink-0 font-title text-sm text-muted-foreground">
        vs
      </span>
      <div className="flex min-w-0 flex-row-reverse items-center gap-3 text-right">
        <span className="group-data-[narrow]/vs:hidden h-[34px] w-[34px] shrink-0 rounded-full outline outline-[1.5px] outline-offset-2 outline-border">
          <Photo src={partner.photo} alt={partner.name} frameClassName="h-full w-full rounded-full" />
        </span>
        <span className="flex min-w-0 flex-col">
          <b className="truncate font-shout text-[1.6rem] leading-none tabular-nums text-foreground">
            {run.score.theirs}
          </b>
          <span className="max-w-full truncate text-[0.8125rem] font-semibold text-muted-foreground">
            {partner.name}
          </span>
        </span>
      </div>
    </div>
  );
}
