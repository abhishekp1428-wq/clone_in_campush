import { memo, type KeyboardEvent, useCallback, useId } from "react";
import { GraphPaper, INK, THEM, YOU } from "@/components/duo/games/marks/papers";
import { InkPath } from "@/components/motion/InkPath";
import { cellName } from "@/lib/games/ttt";
import { INK as INK_TIMING } from "@/lib/motion";
import type { Participant, TicTacToeRun, TttMark } from "@/types";
import { gridStep, useRovingFocus } from "./rovingFocus";

const BOARD_SIZE = 300;
const CELL_SIZE = 100;
const CENTRE_OFFSET = CELL_SIZE / 2;
const MARK_REACH = 26;
const RING_RADIUS = 27;
const RING_GAP_X = RING_RADIUS * Math.sin((10 * Math.PI) / 180);
const RING_GAP_Y = RING_RADIUS * Math.cos((10 * Math.PI) / 180);
const WIN_REACH = 30;
const GRID_STEP = gridStep(3, 9);
const GRID_LINES = [
  "M100 16Q94 150 100 284",
  "M200 16Q206 150 200 284",
  "M16 100Q150 94 284 100",
  "M16 200Q150 206 284 200",
] as const;

export interface TicTacToeBoardProps {
  run: TicTacToeRun;
  partnerName: string;
  picked: number | null;
  canPlay: boolean;
  compact?: boolean;
  onActivate(at: number): void;
}

function centre(at: number): { x: number; y: number } {
  return { x: CENTRE_OFFSET + CELL_SIZE * (at % 3), y: CENTRE_OFFSET + CELL_SIZE * Math.floor(at / 3) };
}

function xPath(at: number): string {
  const { x, y } = centre(at);
  return `M${x - MARK_REACH} ${y - MARK_REACH}L${x + MARK_REACH} ${y + MARK_REACH}M${x + MARK_REACH} ${y - MARK_REACH}L${x - MARK_REACH} ${y + MARK_REACH}`;
}

function oPath(at: number): string {
  const { x, y } = centre(at);
  return `M${x + RING_GAP_X} ${y - RING_GAP_Y}A${RING_RADIUS} ${RING_RADIUS} 0 1 1 ${x - RING_GAP_X} ${y - RING_GAP_Y}`;
}

function winningPath(line: readonly number[] | null): string {
  if (!line || line.length < 2) return "M0 0";
  const start = centre(line[0] ?? 0);
  const end = centre(line[line.length - 1] ?? 0);
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) return "M0 0";
  const x = (dx / length) * WIN_REACH;
  const y = (dy / length) * WIN_REACH;
  return `M${start.x - x} ${start.y - y}L${end.x + x} ${end.y + y}`;
}

function xSide(mark: TttMark): Participant {
  return mark === "x" ? "me" : "them";
}

function pen(owner: Participant): string {
  return owner === "me" ? YOU : THEM;
}

interface CellButtonProps {
  at: number;
  label: string;
  tabIndex: 0 | -1;
  pressed: boolean;
  disabled: boolean;
  targetRef(el: HTMLButtonElement | null): void;
  onActivate(at: number): void;
  onArrow(at: number, event: globalThis.KeyboardEvent): void;
}

const CellButton = memo(function CellButton({
  at,
  label,
  tabIndex,
  pressed,
  disabled,
  targetRef,
  onActivate,
  onArrow,
}: CellButtonProps) {
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!disabled) onActivate(at);
      return;
    }
    onArrow(at, event.nativeEvent);
  };

  return (
    <button
      ref={targetRef}
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      aria-disabled={disabled}
      tabIndex={tabIndex}
      onClick={() => {
        if (!disabled) onActivate(at);
      }}
      onKeyDown={keyDown}
      className="min-h-11 min-w-11 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    />
  );
});

function TicTacToeBoardView({ run, partnerName, picked, canPlay, compact = false, onActivate }: TicTacToeBoardProps) {
  const focus = useRovingFocus(9, GRID_STEP, picked ?? 0);
  const onKeyDown = focus.onKeyDown;
  const onArrow = useCallback((at: number, event: globalThis.KeyboardEvent) => onKeyDown(at)(event), [onKeyDown]);
  const id = useId();
  const xOwner = xSide(run.mark);
  const oOwner = xOwner === "me" ? "them" : "me";
  const winningOwner = run.winner === "them" ? "them" : "me";
  const patternId = `ttt-grid-${id}`;

  return (
    <div
      className={`${compact ? "w-[min(200px,calc(100%-2rem))]" : "w-[min(300px,calc(100%-2rem))]"} on-paper relative mx-auto mt-5 aspect-square -rotate-[0.6deg] overflow-hidden rounded-[6px] bg-paper card-shadow`}
      aria-hidden={compact || undefined}
    >
      <svg
        viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
        aria-hidden="true"
        className="on-paper pointer-events-none absolute inset-0 h-full w-full"
      >
        <GraphPaper id={patternId} size={BOARD_SIZE} />
        {GRID_LINES.map((d) => (
          <path key={d} d={d} fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        ))}
        {run.board.map((owner, at) => (
          <g key={at}>
            <InkPath d={xPath(at)} drawn={owner === xOwner} stroke={pen(xOwner)} width={8} />
            <InkPath d={oPath(at)} drawn={owner === oOwner} stroke={pen(oOwner)} width={7} />
            {picked === at && owner === null ? (
              <path
                d={run.mark === "x" ? xPath(at) : oPath(at)}
                fill="none"
                stroke={YOU}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="8 9"
              />
            ) : null}
          </g>
        ))}
        <InkPath
          d={winningPath(run.line)}
          drawn={run.line !== null}
          stroke={pen(winningOwner)}
          width={9}
          delay={INK_TIMING.duration}
        />
      </svg>
      {!compact && (
        <div role="group" aria-label="The board" className="absolute inset-0 grid grid-cols-3">
          {run.board.map((owner, at) => (
            <CellButton
              key={at}
              at={at}
              label={cellName(at, owner, run.mark, partnerName)}
              tabIndex={focus.tabIndex(at)}
              pressed={picked === at}
              disabled={!canPlay || owner !== null}
              targetRef={focus.ref(at)}
              onActivate={onActivate}
              onArrow={onArrow}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export const TicTacToeBoard = memo(TicTacToeBoardView);
