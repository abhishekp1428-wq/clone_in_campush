import { useReducedMotion } from "framer-motion";
import { type ReactNode, useState } from "react";
import { GameShell } from "@/components/duo/games/GameShell";
import { ACTIVITIES } from "@/config/activities";
import { finishHeading, scoredFinish } from "@/lib/games/results";
import { turnLine } from "@/lib/games/turns";
import { cn } from "@/lib/utils";
import { starterFor } from "@/state/duo/activities";
import { useApp } from "@/state/useApp";
import type { ChessPromotion, ChessRun } from "@/types";
import { useLeave, useTalk } from "./gameHooks";
import { GAME_ENDED, GameFinish, PILL, Problem, RunOpening, TurnLine } from "./gameParts";
import type { ActivityScreenProps } from "./types";
import { useRun } from "./useRun";
import { useSteppedAway } from "./useTurnMove";

const KIND = "chess";
const FILES = "abcdefgh";
// Text presentation (U+FE0E), so no phone draws a pawn as an emoji.
const GLYPH: Readonly<Record<string, string>> = {
  K: "♚︎",
  Q: "♛︎",
  R: "♜︎",
  B: "♝︎",
  N: "♞︎",
  P: "♟︎",
};
const NAMES: Readonly<Record<string, string>> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const PROMOTIONS: readonly ChessPromotion[] = ["q", "r", "b", "n"];

function squareName(square: number): string {
  return `${FILES[square % 8]}${8 - Math.floor(square / 8)}`;
}

function pieceName(piece: string): string {
  return `${piece[0] === "w" ? "white" : "black"} ${NAMES[piece[1] ?? "P"]}`;
}

/** Chess: the server checks every move; the screen shows only the moves it says are legal. */
export function Chess({ duo, partner, presence, live, onClose, onTalk, unseen }: ActivityScreenProps) {
  const reduce = useReducedMotion() === true;
  const { clock } = useApp();
  const { run, error, limit, busy, answer, end, restart } = useRun(duo, KIND, { unseen });
  const left = useSteppedAway(live, run?.id);
  const leave = useLeave(end, onClose);
  const talk = useTalk(duo.id, onTalk);
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);
  const [promotion, setPromotion] = useState<ChessPromotion>("q");
  const [resigning, setResigning] = useState(false);
  const [moveCount, setMoveCount] = useState<number | null>(null);

  // A new move on the board (yours landed, or theirs came in): any half-made choice goes.
  if (run && moveCount !== run.moves.length) {
    setMoveCount(run.moves.length);
    setFrom(null);
    setTo(null);
    setResigning(false);
  }

  const shell = (children: ReactNode, announcement = "") => (
    <GameShell
      title={ACTIVITIES[KIND].title}
      kind={KIND}
      partner={partner}
      presence={presence}
      onClose={onClose}
      menu={run && run.status !== "completed" ? { onEnd: leave } : undefined}
      aside={run ? `You're ${run.color}` : undefined}
    >
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {children}
    </GameShell>
  );

  if (!run) return shell(<RunOpening error={error} limit={limit} onRetry={restart} />);

  const over = run.status === "completed";
  const mine = !over && run.turn === "me";
  const targets = from === null ? [] : run.legal.filter((move) => move.from === from);
  const chosen = targets.find((move) => move.to === to) ?? null;
  const last = run.moves[run.moves.length - 1];
  const latest = last
    ? `${last.by === "me" ? "You" : partner.name} moved ${squareName(last.from)} to ${squareName(last.to)}${last.check ? ", check" : ""}.`
    : "";

  const tapSquare = (square: number) => {
    if (!mine || busy) return;
    if (from !== null && targets.some((move) => move.to === square)) {
      setTo(square);
      return;
    }
    setFrom(run.legal.some((move) => move.from === square) ? square : null);
    setTo(null);
  };

  const play = () => {
    if (!chosen || busy) return;
    void answer(`m${run.moves.length + 1}`, {
      type: "chess_move",
      fromSquare: chosen.from,
      toSquare: chosen.to,
      ...(chosen.promotes ? { promotion } : {}),
    });
  };

  const resign = () => {
    if (!resigning) {
      setResigning(true);
      return;
    }
    void answer("resign", { type: "resign" });
  };

  if (over) {
    const finish = run.ended || run.winner === null ? null : scoredFinish(KIND, run.winner, null, partner.name);
    const words = run.ended ? GAME_ENDED : run.winner ? finishHeading(run.winner, partner.name) : "";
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
        top={<ResultLine run={run} partnerName={partner.name} />}
      >
        <Board run={run} from={null} to={null} targets={[]} canPlay={false} onTap={() => undefined} compact />
      </GameFinish>,
      words,
    );
  }

  // The shared turn words need who moved and when, nothing more.
  const moves = run.moves.map((m) => ({ by: m.by, at: m.to, madeAt: m.madeAt }));
  const status = turnLine({ turn: run.turn, moves }, { partnerName: partner.name, live, left, now: clock });
  return shell(
    <div className="flex flex-1 flex-col">
      <Captured run={run} side="them" />
      <Board run={run} from={from} to={to} targets={targets.map((move) => move.to)} canPlay={mine} onTap={tapSquare} />
      <Captured run={run} side="me" />
      {run.inCheck && mine && <p className="mt-2 text-center font-title text-primary-ink">You're in check.</p>}
      <TurnLine heading={status.heading} detail={status.detail} mine={mine} live={live} />
      <div className="mt-auto px-4 pt-5">
        <Problem error={error} />
        {chosen?.promotes && (
          <div role="radiogroup" aria-label="Promote to" className="mb-3 flex justify-center gap-2">
            {PROMOTIONS.map((piece) => (
              <button
                key={piece}
                type="button"
                role="radio"
                aria-checked={promotion === piece}
                aria-label={NAMES[piece.toUpperCase()]}
                onClick={() => setPromotion(piece)}
                className={cn(
                  "grid h-12 w-12 place-items-center rounded-xl bg-paper text-[1.8rem] text-ink card-shadow on-paper",
                  promotion === piece && "ring-2 ring-primary",
                )}
              >
                {GLYPH[piece.toUpperCase()]}
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={play} disabled={!mine || !chosen || busy} className={cn(PILL, "bg-primary text-ink tap disabled:opacity-45")}>
          {chosen ? `Play ${squareName(chosen.from)} to ${squareName(chosen.to)}` : mine ? "Pick a piece, then a square" : "Play here"}
        </button>
        <button
          type="button"
          onClick={resign}
          disabled={busy}
          className={cn(PILL, "mt-2.5 ring-1 ring-inset ring-border transition-colors hover:bg-card")}
        >
          {resigning ? "Tap again to resign" : "Resign"}
        </button>
      </div>
    </div>,
    latest,
  );
}

function ResultLine({ run, partnerName }: { run: ChessRun; partnerName: string }) {
  if (run.ended || !run.result) return null;
  const how: Record<NonNullable<ChessRun["result"]>, string> = {
    checkmate: "Checkmate",
    stalemate: "Stalemate",
    repetition: "The same position three times",
    fifty_moves: "Fifty moves with no capture",
    material: "Not enough pieces left to mate",
    resigned: run.winner === "me" ? `${partnerName} resigned` : "You resigned",
  };
  return <p className="mt-1.5 text-center font-title text-[0.969rem]">{how[run.result]}</p>;
}

/** The pieces a side has taken, small, by its edge of the board. */
function Captured({ run, side }: { run: ChessRun; side: "me" | "them" }) {
  const taken = run.moves.filter((move) => move.by === side && move.captured).map((move) => move.captured as string);
  return (
    <p aria-label={side === "me" ? "Pieces you took" : "Pieces they took"} className="mx-auto mt-1 min-h-6 text-[1.1rem] leading-6 text-ink">
      {taken.map((piece, i) => (
        <span key={`${piece}-${i}`} className={piece[0] === "w" ? "text-paper [-webkit-text-stroke:1px_hsl(var(--ink))]" : ""}>
          {GLYPH[piece[1] ?? "P"]}
        </span>
      ))}
    </p>
  );
}

function Board({
  run,
  from,
  to,
  targets,
  canPlay,
  onTap,
  compact = false,
}: {
  run: ChessRun;
  from: number | null;
  to: number | null;
  targets: number[];
  canPlay: boolean;
  onTap: (square: number) => void;
  compact?: boolean;
}) {
  // Your side at the bottom.
  const order = Array.from({ length: 64 }, (_, i) => (run.color === "white" ? i : 63 - i));
  const last = run.moves[run.moves.length - 1];
  const checked = run.inCheck ? run.board.findIndex((piece) => piece === `${run.turn === "me" ? run.color[0] : run.color === "white" ? "b" : "w"}K`) : -1;
  return (
    <div
      role="grid"
      aria-label="The board"
      className={cn(
        "mx-auto mt-2 grid aspect-square grid-cols-8 overflow-hidden rounded-lg card-shadow on-paper",
        compact ? "w-[min(70vw,18rem)]" : "w-[min(92vw,24rem)]",
      )}
    >
      {order.map((square) => {
        const piece = run.board[square];
        const dark = (Math.floor(square / 8) + (square % 8)) % 2 === 1;
        const target = targets.includes(square);
        const moved = last && (last.from === square || last.to === square);
        return (
          <button
            key={square}
            type="button"
            role="gridcell"
            tabIndex={canPlay ? 0 : -1}
            aria-label={`${squareName(square)}${piece ? `, ${pieceName(piece)}` : ""}${target ? ", can move here" : ""}`}
            aria-selected={from === square || to === square}
            onClick={() => onTap(square)}
            className={cn(
              "relative grid aspect-square place-items-center text-[min(8.5vw,2.25rem)] leading-none",
              dark ? "bg-[hsl(var(--desk))]" : "bg-paper",
              moved && "bg-[hsl(var(--gold)/0.35)]",
              (from === square || to === square) && "ring-2 ring-inset ring-primary",
              checked === square && "bg-[hsl(var(--primary)/0.35)]",
            )}
          >
            {piece && (
              <span
                aria-hidden
                className={piece[0] === "w" ? "text-paper [-webkit-text-stroke:1.2px_hsl(var(--ink))]" : "text-ink"}
              >
                {GLYPH[piece[1] ?? "P"]}
              </span>
            )}
            {target && (
              <span
                aria-hidden
                className={cn(
                  "absolute rounded-full bg-primary/70",
                  piece ? "inset-1 bg-transparent ring-2 ring-primary/70" : "h-[28%] w-[28%]",
                )}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
