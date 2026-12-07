import { motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useState } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { LIFT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import type { LudoRun, LudoStep } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "ludo";
const HOME = 56;
type Cell = readonly [row: number, col: number];

/*
 * The 15 by 15 board. The shared track is 52 squares clockwise from red's start
 * (6,1); yellow starts 26 squares on, at (8,13). Red's base is the top-left
 * corner, yellow's the bottom-right, and each home column runs to the middle.
 */
const TRACK: readonly Cell[] = [
  ...[1, 2, 3, 4, 5].map((c) => [6, c] as const),
  ...[5, 4, 3, 2, 1, 0].map((r) => [r, 6] as const),
  [0, 7],
  [0, 8],
  ...[1, 2, 3, 4, 5].map((r) => [r, 8] as const),
  ...[9, 10, 11, 12, 13, 14].map((c) => [6, c] as const),
  [7, 14],
  [8, 14],
  ...[13, 12, 11, 10, 9].map((c) => [8, c] as const),
  ...[9, 10, 11, 12, 13, 14].map((r) => [r, 8] as const),
  [14, 7],
  [14, 6],
  ...[13, 12, 11, 10, 9].map((r) => [r, 6] as const),
  ...[5, 4, 3, 2, 1, 0].map((c) => [8, c] as const),
  [7, 0],
  [6, 0],
];
const START = { red: 0, yellow: 26 } as const;
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const HOME_COLUMN = {
  red: [1, 2, 3, 4, 5].map((c) => [7, c] as const),
  yellow: [13, 12, 11, 10, 9].map((c) => [7, c] as const),
} as const;
const BASE = {
  red: [[1.5, 1.5], [1.5, 3.5], [3.5, 1.5], [3.5, 3.5]],
  yellow: [[10.5, 10.5], [10.5, 12.5], [12.5, 10.5], [12.5, 12.5]],
} as const;

/** Where a token is drawn: its colour's own position on the board. */
function cellOf(color: "red" | "yellow", token: number, pos: number): readonly [number, number] {
  if (pos === -1) return BASE[color][token] as readonly [number, number];
  if (pos >= HOME) return [7, 7];
  if (pos > 50) return HOME_COLUMN[color][pos - 51] as Cell;
  return TRACK[(START[color] + pos) % 52] as Cell;
}

function stepLine(step: LudoStep, partnerName: string): string {
  const who = step.by === "me" ? "You" : partnerName;
  if (step.passed === "three_sixes") return `${who} rolled a third 6 in a row: the turn passes.`;
  if (step.passed === "no_move") return `${who} rolled ${step.dice}: no move.`;
  if (step.from === -1) return `${who} rolled a 6 and brought a token out.`;
  const parts = [`${who} rolled ${step.dice}`];
  if (step.to === HOME) parts.push("and got a token home");
  if (step.captured > 0) parts.push(step.by === "me" ? `and sent ${partnerName}'s token back` : "and sent your token back");
  return `${parts.join(" ")}.`;
}

/** Ludo for two: the server rolls, moves what can only go one way, and asks only for real choices. */
export function Ludo({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const [resigning, setResigning] = useState(false);

  const shell = (children: ReactNode, announcement = "") => (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={run && run.status !== "completed" ? { onEnd: leave } : undefined}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  const over = run.status === "completed";
  const recent = run.steps.slice(-3);
  const announcement = recent.length ? stepLine(recent[recent.length - 1] as LudoStep, partner.name) : "";

  if (over) {
    const home = (tokens: number[]) => tokens.filter((pos) => pos === HOME).length;
    const finish =
      run.ended || run.winner === null
        ? null
        : scoredFinish(KIND, run.winner, { mine: home(run.mine), theirs: home(run.theirs) }, partner.name);
    return shell(
      <GameFinish
        finish={finish}
        runId={run.id}
        at={run.completedAt ?? run.updatedAt}
        error={error}
        reduce={reduce}
        onAgain={restart}
        onTalk={() => talk(starterFor(run, partner.name))}
        onDone={onClose}
      >
        <Board run={run} canPlay={false} onTap={() => undefined} reduce={reduce} compact />
      </GameFinish>,
      run.ended ? GAME_ENDED : run.winner ? finishHeading(run.winner, partner.name) : "",
    );
  }

  const mine = run.turn === "me" && run.key !== null;
  const move = (token: number) => {
    if (!mine || busy || !run.key || !run.choices.includes(token)) return;
    void answer(run.key, { type: "token", token });
  };

  return shell(
    <div className="flex flex-1 flex-col">
      <Board run={run} canPlay={mine && !busy} onTap={move} reduce={reduce} />
      <div className="mx-5 mt-3 flex items-center justify-center gap-3">
        {run.dice !== null && (
          <motion.span
            key={`${run.steps.length}-${run.dice}`}
            initial={reduce ? false : { rotate: -90, scale: 0.6 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={LIFT}
            aria-label={`Rolled ${run.dice}`}
            className="grid h-12 w-12 place-items-center rounded-xl bg-paper font-shout text-[1.6rem] text-ink card-shadow on-paper"
          >
            {run.dice}
          </motion.span>
        )}
        <p className="font-title text-[1.05rem]">
          {mine ? "Your roll: tap a token to move it." : `${partner.name}'s turn.`}
        </p>
      </div>
      {mine && (
        <div role="group" aria-label="Move a token" className="mx-4 mt-3 flex justify-center gap-2">
          {run.choices.map((token) => (
            <button
              key={token}
              type="button"
              onClick={() => move(token)}
              disabled={busy}
              className="min-h-12 min-w-12 rounded-full bg-primary px-4 font-title text-ink tap disabled:opacity-45"
            >
              {`Token ${token + 1}`}
            </button>
          ))}
        </div>
      )}
      <ul className="mx-5 mt-3 space-y-1 text-center text-[0.9375rem] text-muted-foreground">
        {recent.map((step, i) => (
          <li key={`${run.steps.length}-${i}`}>{stepLine(step, partner.name)}</li>
        ))}
      </ul>
      <div className="mt-auto px-4 pt-5">
        <Problem error={error} />
        <button
          type="button"
          onClick={() => (resigning ? void answer("resign", { type: "resign" }) : setResigning(true))}
          disabled={busy}
          className={cn(PILL, "ring-1 ring-inset ring-border transition-colors hover:bg-card")}
        >
          {resigning ? "Tap again to give up the game" : "Give up the game"}
        </button>
      </div>
    </div>,
    announcement,
  );
}

function Board({
  run,
  canPlay,
  onTap,
  reduce,
  compact = false,
}: {
  run: LudoRun;
  canPlay: boolean;
  onTap: (token: number) => void;
  reduce: boolean;
  compact?: boolean;
}) {
  const theirColor: LudoRun["color"] = run.color === "red" ? "yellow" : "red";
  const unit = 100 / 15;
  const zone = (color: "red" | "yellow") => (color === run.color ? "hsl(var(--primary))" : "hsl(var(--ink))");
  const tokens = [
    ...run.theirs.map((pos, token) => ({ mine: false, token, pos, color: theirColor })),
    ...run.mine.map((pos, token) => ({ mine: true, token, pos, color: run.color })),
  ];
  return (
    <div className={cn("relative mx-auto mt-2 aspect-square", compact ? "w-[min(70vw,18rem)]" : "w-[min(92vw,24rem)]")}>
      <svg viewBox="0 0 15 15" aria-hidden className="absolute inset-0 h-full w-full rounded-lg card-shadow on-paper">
        <rect width="15" height="15" fill="hsl(var(--paper))" />
        {(["red", "yellow"] as const).map((color) => {
          const [r, c] = color === "red" ? [0, 0] : [9, 9];
          return (
            <rect key={color} x={c + 0.4} y={r + 0.4} width="5.2" height="5.2" rx="0.6" fill="none" stroke={zone(color)} strokeWidth="0.25" />
          );
        })}
        {TRACK.map(([r, c], i) => (
          <rect
            key={`t${i}`}
            x={c}
            y={r}
            width="1"
            height="1"
            fill={i === START[run.color] ? "hsl(var(--primary) / 0.25)" : i === START[theirColor] ? "hsl(var(--ink) / 0.15)" : "none"}
            stroke="hsl(var(--border))"
            strokeWidth="0.04"
          />
        ))}
        {[...SAFE].map((i) => {
          const [r, c] = TRACK[i] as Cell;
          return <text key={`s${i}`} x={c + 0.5} y={r + 0.72} textAnchor="middle" fontSize="0.6" fill="hsl(var(--muted-foreground))">★</text>;
        })}
        {(["red", "yellow"] as const).map((color) =>
          HOME_COLUMN[color].map(([r, c]) => (
            <rect key={`h${color}${c}`} x={c} y={r} width="1" height="1" fill={color === run.color ? "hsl(var(--primary) / 0.3)" : "hsl(var(--ink) / 0.18)"} />
          )),
        )}
        <rect x="6" y="6" width="3" height="3" fill="hsl(var(--gold) / 0.35)" />
      </svg>
      {tokens.map(({ mine, token, pos, color }) => {
        const [r, c] = cellOf(color, token, pos);
        const movable = canPlay && mine && run.choices.includes(token);
        return (
          <motion.button
            key={`${mine ? "m" : "t"}${token}`}
            type="button"
            disabled={!movable}
            onClick={() => onTap(token)}
            aria-label={`${mine ? "Your" : "Their"} token ${token + 1}${pos === -1 ? ", in base" : pos >= HOME ? ", home" : ""}${movable ? ", can move" : ""}`}
            initial={false}
            animate={{ left: `${c * unit}%`, top: `${r * unit}%` }}
            transition={reduce ? { duration: 0 } : LIFT}
            className={cn(
              "absolute grid place-items-center rounded-full",
              movable && "z-10 ring-2 ring-primary ring-offset-2 ring-offset-paper",
            )}
            style={{ width: `${unit}%`, height: `${unit}%` }}
          >
            <span
              className={cn("block h-[78%] w-[78%] rounded-full border-2", mine ? "bg-primary border-paper" : "bg-ink border-paper")}
            />
          </motion.button>
        );
      })}
    </div>
  );
}
