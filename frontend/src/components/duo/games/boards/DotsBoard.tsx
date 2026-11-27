import { motion } from "framer-motion";
import { memo, type KeyboardEvent, useCallback, useId } from "react";
import { GraphPaper, INK, INK as THEIR_PEN, THEM, YOU, YOU_LETTERS } from "@/components/duo/games/marks/papers";
import { InkPath } from "@/components/motion/InkPath";
import { lineName, linePath, lineTarget } from "@/lib/games/dots";
import { INK as INK_TIMING } from "@/lib/motion";
import { initialsOf } from "@/lib/games/turns";
import type { DotsAndBoxesRun, Participant } from "@/types";
import { dotsStep } from "@/lib/games/dots";
import { useRovingFocus } from "./rovingFocus";

const BOARD_SIZE = 300;
const DOT_SIDE = 5;
const BOX_SIDE = DOT_SIDE - 1;
const DOT_ORIGIN = 42;
const DOT_GAP = 54;
const DOT_RADIUS = 5;
const LINE_COUNT = BOX_SIDE * DOT_SIDE * 2;
const BOX_COUNT = BOX_SIDE * BOX_SIDE;

export interface DotsBoardProps {
  run: DotsAndBoxesRun;
  myName: string;
  partnerName: string;
  reduce: boolean;
  picked: number | null;
  canPlay: boolean;
  compact?: boolean;
  onActivate(line: number): void;
}

interface DotsLineProps {
  line: number;
  owner: Participant | null;
}

const DotsLine = memo(function DotsLine({ line, owner }: DotsLineProps) {
  return <InkPath d={linePath(line)} drawn={owner !== null} stroke={owner === "me" ? YOU : THEM} width={5} />;
});

interface BoxInitialProps {
  box: number;
  owner: Participant | null;
  mine: string;
  theirs: string;
  reduce: boolean;
}

const BoxInitial = memo(function BoxInitial({ box, owner, mine, theirs, reduce }: BoxInitialProps) {
  const column = box % BOX_SIDE;
  const row = Math.floor(box / BOX_SIDE);
  return (
    <motion.text
      x={69 + DOT_GAP * column}
      y={80 + DOT_GAP * row}
      textAnchor="middle"
      className="font-shout"
      fontSize={30}
      fill={owner === "me" ? YOU_LETTERS : INK}
      initial={false}
      animate={{ opacity: owner ? 1 : 0 }}
      transition={reduce ? { duration: 0 } : { ...INK_TIMING, delay: INK_TIMING.duration }}
    >
      {owner === "me" ? mine : owner === "them" ? theirs : ""}
    </motion.text>
  );
});

interface LineTargetProps {
  line: number;
  owner: Participant | null;
  picked: boolean;
  disabled: boolean;
  tabIndex: 0 | -1;
  partnerName: string;
  targetRef(el: SVGElement | null): void;
  onActivate(line: number): void;
  onArrow(line: number, event: globalThis.KeyboardEvent): void;
}

const LineTarget = memo(function LineTarget({
  line,
  owner,
  picked,
  disabled,
  tabIndex,
  partnerName,
  targetRef,
  onActivate,
  onArrow,
}: LineTargetProps) {
  const keyDown = (event: KeyboardEvent<SVGPolygonElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!disabled) onActivate(line);
      return;
    }
    onArrow(line, event.nativeEvent);
  };

  return (
    <polygon
      ref={targetRef}
      role="button"
      tabIndex={tabIndex}
      aria-label={lineName(line, owner, partnerName)}
      aria-pressed={picked}
      aria-disabled={disabled}
      points={lineTarget(line)}
      fill="transparent"
      stroke="none"
      className="outline-hidden focus-visible:[stroke:hsl(var(--ring))] focus-visible:[stroke-width:2]"
      onClick={() => {
        if (!disabled) onActivate(line);
      }}
      onKeyDown={keyDown}
    />
  );
});

function DotsBoardView({
  run,
  myName,
  partnerName,
  reduce,
  picked,
  canPlay,
  compact = false,
  onActivate,
}: DotsBoardProps) {
  const focus = useRovingFocus(LINE_COUNT, dotsStep, picked ?? 0);
  const onKeyDown = focus.onKeyDown;
  const onArrow = useCallback((line: number, event: globalThis.KeyboardEvent) => onKeyDown(line)(event), [onKeyDown]);
  const patternId = `dots-grid-${useId()}`;
  const initials = initialsOf(myName, partnerName);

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
        {Array.from({ length: LINE_COUNT }, (_, line) => (
          <DotsLine key={line} line={line} owner={run.lines[line] ?? null} />
        ))}
        {Array.from({ length: BOX_COUNT }, (_, box) => (
          <BoxInitial
            key={box}
            box={box}
            owner={run.boxes[box] ?? null}
            mine={initials.mine}
            theirs={initials.theirs}
            reduce={reduce}
          />
        ))}
        {picked !== null && run.lines[picked] === null ? (
          <path
            d={linePath(picked)}
            fill="none"
            stroke={YOU}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray="6 8"
          />
        ) : null}
        {Array.from({ length: DOT_SIDE * DOT_SIDE }, (_, dot) => (
          <circle
            key={dot}
            cx={DOT_ORIGIN + DOT_GAP * (dot % DOT_SIDE)}
            cy={DOT_ORIGIN + DOT_GAP * Math.floor(dot / DOT_SIDE)}
            r={DOT_RADIUS}
            fill={THEIR_PEN}
          />
        ))}
      </svg>
      {!compact && (
        <svg
          viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
          role="group"
          aria-label="The board"
          className="absolute inset-0 h-full w-full"
        >
          {Array.from({ length: LINE_COUNT }, (_, line) => {
            const owner = run.lines[line] ?? null;
            return (
              <LineTarget
                key={line}
                line={line}
                owner={owner}
                picked={picked === line}
                disabled={!canPlay || owner !== null}
                tabIndex={focus.tabIndex(line)}
                partnerName={partnerName}
                targetRef={focus.ref(line)}
                onActivate={onActivate}
                onArrow={onArrow}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}

export const DotsBoard = memo(DotsBoardView);
