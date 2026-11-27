import { motion } from "framer-motion";
import { memo, useCallback } from "react";
import { MUTED, PAPER, THEM, YOU, YOU_LETTERS } from "@/components/duo/games/marks/papers";
import { InkPath } from "@/components/motion/InkPath";
import { columnName } from "@/lib/games/dropFour";
import { initialsOf } from "@/lib/games/turns";
import { INK as INK_TIMING } from "@/lib/motion";
import type { DropFourRun, Participant } from "@/types";
import { gridStep, useRovingFocus } from "./rovingFocus";

const FOUR_BOARD = { width: 336, height: 344, pitch: 48, hole: 19, disc: 17, strip: 56 } as const;

const COLUMN_COUNT = 7;
const ROW_COUNT = 6;

export interface DropFourBoardProps {
  run: DropFourRun;
  myName: string;
  partnerName: string;
  reduce: boolean;
  picked: number | null;
  canPlay: boolean;
  compact?: boolean;
  onActivate(column: number): void;
}

interface DiscProps {
  column: number;
  row: number;
  owner: Participant | null;
  mine: string;
  theirs: string;
  reduce: boolean;
}

function discPath(column: number, row: number): string {
  const x = 24 + FOUR_BOARD.pitch * column;
  const y = 320 - FOUR_BOARD.pitch * row;
  const r = FOUR_BOARD.hole;
  return `M${x} ${y - r}a${r} ${r} 0 1 0 0 ${r * 2}a${r} ${r} 0 1 0 0 ${-r * 2}`;
}

const Disc = memo(function Disc({ column, row, owner, mine, theirs, reduce }: DiscProps) {
  const x = 24 + FOUR_BOARD.pitch * column;
  const y = 320 - FOUR_BOARD.pitch * row;
  const initial = owner === "me" ? mine : owner === "them" ? theirs : "";
  const pen = owner === "me" ? YOU : THEM;

  return (
    <g>
      <InkPath d={discPath(column, row)} drawn={owner !== null} stroke={pen} width={3} />
      <motion.circle
        cx={x}
        cy={y}
        r={FOUR_BOARD.disc}
        fill={pen}
        initial={false}
        animate={{ opacity: owner === null ? 0 : 1 }}
        transition={reduce ? { duration: 0 } : INK_TIMING}
      />
      <motion.text
        x={x}
        y={y + 7}
        textAnchor="middle"
        className="font-shout"
        fontSize={20}
        fill={owner === "me" ? YOU_LETTERS : PAPER}
        initial={false}
        animate={{ opacity: owner === null ? 0 : 1 }}
        transition={reduce ? { duration: 0 } : INK_TIMING}
      >
        {initial}
      </motion.text>
    </g>
  );
});

interface ColumnTargetProps {
  column: number;
  height: number;
  picked: boolean;
  disabled: boolean;
  tabIndex: 0 | -1;
  targetRef(el: HTMLElement | null): void;
  onArrow(column: number, event: globalThis.KeyboardEvent): void;
  onActivate(column: number): void;
}

const ColumnTarget = memo(function ColumnTarget({
  column,
  height,
  picked,
  disabled,
  tabIndex,
  targetRef,
  onArrow,
  onActivate,
}: ColumnTargetProps) {
  return (
    <button
      ref={targetRef}
      type="button"
      aria-label={columnName(column, height)}
      aria-pressed={picked}
      aria-disabled={disabled}
      tabIndex={tabIndex}
      onKeyDown={(event) => onArrow(column, event.nativeEvent)}
      onClick={() => {
        if (!disabled) onActivate(column);
      }}
      className="min-w-0 rounded-sm outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    />
  );
});

function winningPath(run: DropFourRun): string {
  const line = run.line;
  const first = line?.[0];
  const last = line?.[line.length - 1];
  if (!first || !last || line.length < 2) return "M0 0";

  const x1 = 24 + FOUR_BOARD.pitch * first.column;
  const y1 = 320 - FOUR_BOARD.pitch * first.row;
  const x2 = 24 + FOUR_BOARD.pitch * last.column;
  const y2 = 320 - FOUR_BOARD.pitch * last.row;
  const length = Math.hypot(x2 - x1, y2 - y1);
  const extra = 14;
  const dx = ((x2 - x1) / length) * extra;
  const dy = ((y2 - y1) / length) * extra;
  return `M${x1 - dx} ${y1 - dy}L${x2 + dx} ${y2 + dy}`;
}

function DropFourBoardView({
  run,
  myName,
  partnerName,
  reduce,
  picked,
  canPlay,
  compact = false,
  onActivate,
}: DropFourBoardProps) {
  const focus = useRovingFocus(7, gridStep(7, 7), picked ?? 3);
  const onKeyDown = focus.onKeyDown;
  const onArrow = useCallback((column: number, event: globalThis.KeyboardEvent) => onKeyDown(column)(event), [onKeyDown]);
  const initials = initialsOf(myName, partnerName);
  const pickedX = picked === null ? null : 24 + FOUR_BOARD.pitch * picked;
  const boardStyle = compact
    ? "w-[min(220px,calc(100%-2rem))]"
    : "w-[min(340px,calc(100%-2rem))]";

  return (
    <div
      role="group"
      aria-label="The board"
      aria-hidden={compact || undefined}
      className={`${boardStyle} on-paper relative mx-auto mt-5 aspect-[336/344] overflow-hidden rounded-[6px] bg-paper card-shadow`}
    >
      <svg
        viewBox={`0 0 ${FOUR_BOARD.width} ${FOUR_BOARD.height}`}
        aria-hidden="true"
        className="on-paper pointer-events-none absolute inset-0 h-full w-full"
      >
        <rect width={FOUR_BOARD.width} height={FOUR_BOARD.height} fill={PAPER} />
        {Array.from({ length: COLUMN_COUNT * ROW_COUNT }, (_, index) => {
          const column = Math.floor(index / ROW_COUNT);
          const row = index % ROW_COUNT;
          const x = 24 + FOUR_BOARD.pitch * column;
          const y = 320 - FOUR_BOARD.pitch * row;
          return <circle key={index} cx={x} cy={y} r={FOUR_BOARD.hole} fill="none" stroke={MUTED} strokeWidth={2} />;
        })}
        {Array.from({ length: COLUMN_COUNT }, (_, column) =>
          Array.from({ length: ROW_COUNT }, (_, row) => (
            <Disc
              key={`${column}:${row}`}
              column={column}
              row={row}
              owner={run.columns[column]?.[row] ?? null}
              mine={initials.mine}
              theirs={initials.theirs}
              reduce={reduce}
            />
          )),
        )}
        {pickedX !== null && canPlay ? (
          <g aria-hidden="true">
            <circle cx={pickedX} cy={FOUR_BOARD.strip / 2 + 8} r={FOUR_BOARD.disc} fill={YOU} />
            <path
              d={`M${pickedX - 12} 4v8M${pickedX} 4v8M${pickedX + 12} 4v8`}
              fill="none"
              stroke={YOU}
              strokeWidth={3}
              strokeLinecap="round"
            />
          </g>
        ) : null}
        <InkPath d={winningPath(run)} drawn={run.line !== null} stroke={run.winner === "them" ? THEM : YOU} width={8} delay={INK_TIMING.duration} />
      </svg>
      {!compact && (
        <div role="group" aria-label="Columns" className="absolute inset-0 grid grid-cols-7">
          {Array.from({ length: COLUMN_COUNT }, (_, column) => {
            const height = run.columns[column]?.length ?? 0;
            const disabled = !canPlay || height >= ROW_COUNT;
            return (
              <ColumnTarget
                key={column}
                column={column}
                height={height}
                picked={picked === column}
                disabled={disabled}
                tabIndex={focus.tabIndex(column)}
                targetRef={focus.ref(column)}
                onArrow={onArrow}
                onActivate={onActivate}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

export const DropFourBoard = memo(DropFourBoardView);
