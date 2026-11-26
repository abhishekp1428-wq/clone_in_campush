import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { canMove, parseWalls, replay, whereText, type Direction } from "@/lib/games/maze";
import { cn } from "@/lib/utils";
import type { EggRaceRun } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GameFinish, PILL, Problem, RunOpening } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";

const KIND = "egg_race";
const STEP: Readonly<Record<Direction, readonly [number, number]>> = { U: [0, -1], R: [1, 0], D: [0, 1], L: [-1, 0] };
const KEYS: Readonly<Record<string, Direction>> = { ArrowUp: "U", ArrowRight: "R", ArrowDown: "D", ArrowLeft: "L" };
/** A swipe shorter than this is a tap, not a move. */
const SWIPE_PX = 24;

/** 0:14.2: minutes, seconds and tenths, as the clock reads. */
function clock(ms: number): string {
  const tenths = Math.floor(ms / 100);
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}.${tenths % 10}`;
}

/** 38.0 s: a finished time. */
function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** Where a path of moves passes, cell by cell, from the start. */
function cellsOf(moves: string): [number, number][] {
  const cells: [number, number][] = [[0, 0]];
  for (const move of moves) {
    const [x, y] = cells[cells.length - 1]!;
    const [dx, dy] = STEP[move as Direction];
    cells.push([x + dx, y + dy]);
  }
  return cells;
}

/**
 * The maze on a canvas, drawn only when something changes (so it costs nothing
 * while you think). Words never go inside it: the time and where you are sit
 * beside it, for 200% text and screen readers.
 */
function Maze({ run, mine, theirs, at }: { run: EggRaceRun; mine: string; theirs: string | null; at: [number, number] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const walls = useMemo(() => parseWalls(run.walls, run.cols, run.rows), [run.walls, run.cols, run.rows]);
  useEffect(() => {
    const element = canvas.current;
    const g = element?.getContext("2d");
    if (!element || !g) return;
    const ratio = window.devicePixelRatio || 1;
    const width = element.clientWidth || 280;
    const height = (width * run.rows) / run.cols;
    element.width = Math.round(width * ratio);
    element.height = Math.round(height * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const css = getComputedStyle(element);
    const ink = `hsl(${css.getPropertyValue("--ink").trim()})`;
    const rani = `hsl(${css.getPropertyValue("--primary").trim()})`;
    const paper = `hsl(${css.getPropertyValue("--paper").trim()})`;
    const cell = width / run.cols;
    g.clearRect(0, 0, width, height);
    g.strokeStyle = ink;
    g.lineWidth = 2;
    g.lineCap = "square";
    for (let i = 0; i < walls.length; i += 1) {
      const x = (i % run.cols) * cell;
      const y = Math.floor(i / run.cols) * cell;
      const w = walls[i] ?? 0;
      const edge = (x1: number, y1: number, x2: number, y2: number) => {
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
      };
      g.beginPath();
      if (w & 1) edge(x, y, x + cell, y);
      if (w & 2) edge(x + cell, y, x + cell, y + cell);
      if (w & 4) edge(x, y + cell, x + cell, y + cell);
      if (w & 8) edge(x, y, x, y + cell);
      g.stroke();
    }
    const centre = ([x, y]: [number, number], off: number) => [(x + 0.5) * cell + off, (y + 0.5) * cell + off] as const;
    const path = (moves: string, colour: string, off: number, dash: number[]) => {
      g.save();
      g.strokeStyle = colour;
      g.lineWidth = 2.6;
      g.lineJoin = "round";
      g.lineCap = "round";
      g.setLineDash(dash);
      g.beginPath();
      cellsOf(moves).forEach((c, k) => {
        const [x, y] = centre(c, off);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      });
      g.stroke();
      g.restore();
    };
    if (theirs !== null) path(theirs, ink, 2.5, [4, 4]);
    path(mine, rani, -1.5, []);
    const [ex, ey] = centre([run.egg[0], run.egg[1]], 0);
    g.fillStyle = paper;
    g.strokeStyle = ink;
    g.lineWidth = 1.8;
    g.beginPath();
    g.ellipse(ex, ey, cell * 0.26, cell * 0.33, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (theirs === null) {
      const [px, py] = centre(at, -1.5);
      g.fillStyle = rani;
      g.beginPath();
      g.arc(px, py, cell * 0.2, 0, Math.PI * 2);
      g.fill();
    }
  }, [walls, run.cols, run.rows, run.egg, mine, theirs, at]);
  return (
    <div
      className="mx-auto mt-3 w-full max-w-[300px] -rotate-[0.6deg] rounded-lg p-2.5 card-shadow"
      style={{ backgroundColor: "hsl(var(--desk))" }}
    >
      <canvas ref={canvas} aria-hidden className="block aspect-[3/4] w-full" />
    </div>
  );
}

/**
 * Egg Race (After dark): the same maze for both of you, played alone. Swipe, the
 * arrow keys or the buttons; the clock starts on your first move. Your time stays
 * sealed until the other person finds the egg too; then both paths are drawn,
 * yours in rani and theirs in ink, with both times.
 */
export function EggRace({ duo, partner, presence, onClose, onTalk, unseen }: ActivityScreenProps) {
  const info = ACTIVITIES[KIND];
  const reduce = useReducedMotion() === true;
  const { run, error, limit, answer, end, restart } = useRun(duo, KIND, { unseen });
  const talk = useTalk(duo.id, onTalk);
  const leave = useLeave(end, onClose);
  const [moves, setMoves] = useState("");
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [bumps, setBumps] = useState(0);
  // The path, once it reached the egg: sent, and kept to send again if that failed.
  const [unsent, setUnsent] = useState<{ moves: string; timeMs: number } | null>(null);
  const sent = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  // A rematch is a new run: a new maze, from the start, with the clock stopped.
  const runKey = run?.id ?? null;
  useEffect(() => {
    sent.current = false;
    setMoves("");
    setStartedAt(null);
    setBumps(0);
    setUnsent(null);
  }, [runKey]);

  /** Sends the finished path; if it didn't get through, keeps it to send again (same command). */
  const submit = useCallback(
    async (path: { moves: string; timeMs: number }) => {
      setUnsent(null);
      const landed = await answer("run", { type: "race", moves: path.moves, timeMs: path.timeMs });
      if (landed === null) setUnsent(path);
    },
    [answer],
  );

  const playing = run !== undefined && run !== null && !run.ended && run.status !== "completed" && run.mine === null;
  const walls = useMemo(() => (run ? parseWalls(run.walls, run.cols, run.rows) : null), [run]);
  const at = useMemo<[number, number]>(() => (walls && run ? (replay(walls, run.cols, moves) ?? [0, 0]) : [0, 0]), [walls, run, moves]);

  // The clock ticks a tenth at a time while you play, and not before your first move.
  useEffect(() => {
    if (!playing || startedAt === null) return;
    const timer = window.setInterval(() => setNow(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [playing, startedAt]);

  const move = useCallback(
    (direction: Direction) => {
      if (!playing || !walls || !run || sent.current) return;
      if (!canMove(walls, run.cols, at, direction)) {
        setBumps((n) => n + 1);
        return;
      }
      const first = startedAt ?? Date.now();
      if (startedAt === null) setStartedAt(first);
      const next = moves + direction;
      setMoves(next);
      const end = replay(walls, run.cols, next);
      if (end && end[0] === run.egg[0] && end[1] === run.egg[1]) {
        sent.current = true;
        void submit({ moves: next, timeMs: Date.now() - first });
      }
    },
    [playing, walls, run, at, startedAt, moves, submit],
  );

  useEffect(() => {
    if (!playing) return;
    const onKey = (event: KeyboardEvent) => {
      const direction = KEYS[event.key];
      if (!direction) return;
      event.preventDefault();
      move(direction);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [playing, move]);

  const shell = (children: ReactNode, onEnd?: () => void) => (
    <GameShell title={info.title} kind={KIND} partner={partner} presence={presence} onClose={onClose} menu={onEnd ? { onEnd } : undefined}>
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  if (run.ended || (run.status === "completed" && run.mine && run.theirs)) {
    const line =
      run.winner === "me" ? "You found it first." : run.winner === "them" ? `${partner.name} found it first.` : "The same time, to the tenth.";
    const times =
      run.mine && run.theirs ? (
        <>
          <Maze run={run} mine={run.mine.moves} theirs={run.theirs.moves} at={[0, 0]} />
          <div className="mx-5 mt-3.5 grid grid-cols-2 gap-2.5 text-center">
            <div className="border-t-[3px] border-primary py-2">
              <b className="block font-shout text-[1.6rem]">{seconds(run.mine.timeMs)}</b>
              <small className="text-[0.8125rem] text-muted-foreground">You</small>
            </div>
            <div className="border-t-[3px] border-muted-foreground py-2">
              <b className="block font-shout text-[1.6rem]">{seconds(run.theirs.timeMs)}</b>
              <small className="text-[0.8125rem] text-muted-foreground">{partner.name}</small>
            </div>
          </div>
        </>
      ) : null;
    return shell(
      <div className="flex flex-1 flex-col">
        <p className="sr-only" aria-live="polite">
          {run.ended ? "" : line}
        </p>
        <GameFinish
          finish={
            run.ended || !run.mine || !run.theirs
              ? null
              : { heading: line, stubTitle: "Egg found", stubLine: `${seconds(run.mine.timeMs)} to ${seconds(run.theirs.timeMs)}` }
          }
          runId={run.id}
          at={run.completedAt ?? run.updatedAt}
          error={error}
          reduce={reduce}
          onAgain={restart}
          onTalk={() => talk(null)}
          onDone={onClose}
        >
          {times}
        </GameFinish>
      </div>,
    );
  }

  if (run.mine) {
    return shell(
      <div className="flex flex-1 flex-col px-5 pb-4">
        <p className="mt-1 text-center font-shout text-[1.9rem] tabular-nums">{seconds(run.mine.timeMs)}</p>
        <Maze run={run} mine={run.mine.moves} theirs={null} at={run.egg as [number, number]} />
        <p className="mt-4 text-center text-muted-foreground">
          <span className="font-semibold text-foreground">You found the egg.</span>
          {` Your time stays sealed until ${partner.name} finds it too.`}
        </p>
        <div className="mt-auto pt-4">
          <Problem error={error} />
        </div>
      </div>,
      leave,
    );
  }

  const elapsed = startedAt === null ? 0 : Math.max(0, now - startedAt);
  const where = walls ? whereText(walls, run.cols, at) : "";
  return shell(
    <div className="flex flex-1 flex-col px-5 pb-4">
      <p className="mt-1 text-center font-shout text-[1.9rem] tabular-nums">{clock(elapsed)}</p>
      <motion.div
        key={bumps}
        animate={reduce || bumps === 0 ? undefined : { x: [0, -4, 4, 0] }}
        transition={{ duration: 0.18 }}
        onPointerDown={(event) => (swipe.current = { x: event.clientX, y: event.clientY })}
        onPointerUp={(event) => {
          const from = swipe.current;
          swipe.current = null;
          if (!from) return;
          const dx = event.clientX - from.x;
          const dy = event.clientY - from.y;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
          move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U");
        }}
        className="touch-none"
      >
        <Maze run={run} mine={moves} theirs={null} at={at} />
      </motion.div>
      <p className="mt-2.5 text-center text-[0.84rem] text-muted-foreground" aria-live="polite">
        {where}
      </p>
      <div role="group" aria-label="Move" className="mx-auto mt-2.5 grid grid-cols-3 grid-rows-2 gap-1.5">
        <Pad label="Up" className="col-start-2" onPress={() => move("U")}>
          <ArrowUp className="h-5 w-5" aria-hidden />
        </Pad>
        <Pad label="Left" className="col-start-1 row-start-2" onPress={() => move("L")}>
          <ArrowLeft className="h-5 w-5" aria-hidden />
        </Pad>
        <Pad label="Down" className="col-start-2 row-start-2" onPress={() => move("D")}>
          <ArrowDown className="h-5 w-5" aria-hidden />
        </Pad>
        <Pad label="Right" className="col-start-3 row-start-2" onPress={() => move("R")}>
          <ArrowRight className="h-5 w-5" aria-hidden />
        </Pad>
      </div>
      <div className="mt-auto pt-4">
        <Problem error={error} />
        {unsent && (
          <button type="button" onClick={() => void submit(unsent)} className={cn(PILL, "bg-primary text-ink tap")}>
            Send again
          </button>
        )}
      </div>
    </div>,
    leave,
  );
}

function Pad({ label, className, onPress, children }: { label: string; className: string; onPress: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onPress}
      className={`grid h-[52px] w-[52px] place-items-center rounded-[14px] ring-[1.5px] ring-inset ring-border tap ${className}`}
    >
      {children}
    </button>
  );
}
