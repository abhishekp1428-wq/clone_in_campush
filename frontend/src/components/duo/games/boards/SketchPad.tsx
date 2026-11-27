import { useReducedMotion } from "framer-motion";
import { memo, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { useTimeouts } from "@/hooks/useTimeouts";
import { ROUGH_SKETCH_DRAW_SECONDS, ROUGH_SKETCH_MAX_COORDINATE, ROUGH_SKETCH_MAX_POINTS } from "@/data/duoActivities";
import { replayPlan, strokePath, INK_OUT, TIME_UP } from "@/lib/games/sketch";
import { cn } from "@/lib/utils";
import type { SketchPoint, SketchStroke } from "@/types";
import { THEM, YOU } from "../marks/papers";

const MIN_POINT_DISTANCE = 4;
const MS_PER_SECOND = 1000;

interface SketchPadProps {
  /** After each finished stroke: the whole drawing so far, points as [x, y, t]. */
  onChange(strokes: readonly SketchStroke[]): void;
  /** The first touch (performance.now()), or null after Clear. */
  onStart(at: number | null): void;
  /** Stops taking ink; Send it stays. */
  disabled: boolean;
}

interface SketchViewProps {
  strokes: readonly SketchStroke[];
  pen: "YOU" | "THEM";
  /** Play the replay now (on mount or when it turns true); false shows it drawn. */
  replay: boolean;
  onReplayEnd(): void;
  label: string;
  className?: string;
}

interface ActiveStroke {
  pointerId: number;
  points: SketchPoint[];
  livePath: SVGPathElement;
}

function pointInBoard(event: PointerEvent, rect: DOMRect, firstTouch: number): SketchPoint {
  const x = Math.round(((event.clientX - rect.left) / rect.width) * ROUGH_SKETCH_MAX_COORDINATE);
  const y = Math.round(((event.clientY - rect.top) / rect.height) * ROUGH_SKETCH_MAX_COORDINATE);
  return [
    Math.max(0, Math.min(ROUGH_SKETCH_MAX_COORDINATE, x)),
    Math.max(0, Math.min(ROUGH_SKETCH_MAX_COORDINATE, y)),
    Math.max(0, Math.round(performance.now() - firstTouch)),
  ];
}

/** The drawer's paper. Point-by-point ink goes straight to one SVG path, without a React render. */
export const SketchPad = memo(function SketchPad({ onChange, onStart, disabled }: SketchPadProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const committedRef = useRef<SketchStroke[]>([]);
  const activeRef = useRef<ActiveStroke | null>(null);
  const firstTouch = useRef<number | null>(null);
  const pointCount = useRef(0);
  const stopped = useRef(false);
  const timeoutGeneration = useRef(0);
  const schedule = useTimeouts();
  const [committed, setCommitted] = useState<readonly SketchStroke[]>([]);
  const [stopLine, setStopLine] = useState<string | null>(null);

  const finishStroke = useCallback(() => {
    const active = activeRef.current;
    if (!active) return;
    activeRef.current = null;
    active.livePath.remove();
    const target = svgRef.current;
    if (target?.hasPointerCapture?.(active.pointerId)) target.releasePointerCapture(active.pointerId);
    if (active.points.length === 0) return;
    const next = [...committedRef.current, { points: active.points }];
    committedRef.current = next;
    setCommitted(next);
    onChange(next);
  }, [onChange]);

  const stopForTime = useCallback(() => {
    if (stopped.current) return;
    stopped.current = true;
    setStopLine(TIME_UP);
    finishStroke();
  }, [finishStroke]);

  const addPoint = useCallback((event: PointerEvent) => {
    const active = activeRef.current;
    const svg = svgRef.current;
    const origin = firstTouch.current;
    if (!active || !svg || origin === null || stopped.current) return;
    if (performance.now() - origin >= ROUGH_SKETCH_DRAW_SECONDS * MS_PER_SECOND) {
      stopForTime();
      return;
    }
    if (pointCount.current >= ROUGH_SKETCH_MAX_POINTS) {
      stopped.current = true;
      setStopLine(INK_OUT);
      finishStroke();
      return;
    }
    const candidate = pointInBoard(event, svg.getBoundingClientRect(), origin);
    const previous = active.points.at(-1);
    if (previous && Math.hypot(candidate[0] - previous[0], candidate[1] - previous[1]) < MIN_POINT_DISTANCE) return;
    active.points.push(candidate);
    pointCount.current += 1;
    active.livePath.setAttribute("d", strokePath(active.points));
    if (pointCount.current >= ROUGH_SKETCH_MAX_POINTS) {
      stopped.current = true;
      setStopLine(INK_OUT);
      finishStroke();
    }
  }, [finishStroke, stopForTime]);

  const onPointerDown = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    if (disabled || stopped.current || !event.isPrimary || event.button !== 0 || activeRef.current) return;
    const svg = event.currentTarget;
    const now = performance.now();
    if (firstTouch.current === null) {
      firstTouch.current = now;
      onStart(now);
      const generation = ++timeoutGeneration.current;
      schedule(() => {
        if (generation === timeoutGeneration.current) stopForTime();
      }, ROUGH_SKETCH_DRAW_SECONDS * MS_PER_SECOND);
    }
    if (pointCount.current >= ROUGH_SKETCH_MAX_POINTS) {
      stopped.current = true;
      setStopLine(INK_OUT);
      return;
    }
    if (typeof svg.setPointerCapture === "function") svg.setPointerCapture(event.pointerId);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("data-live-stroke", "");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", YOU);
    path.setAttribute("stroke-width", "6");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.append(path);
    activeRef.current = { pointerId: event.pointerId, points: [], livePath: path };
    addPoint(event.nativeEvent);
  }, [addPoint, disabled, onStart, schedule, stopForTime]);

  const onPointerMove = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    if (activeRef.current?.pointerId !== event.pointerId || stopped.current) return;
    const native = event.nativeEvent;
    const coalesced = native.getCoalescedEvents?.();
    for (const point of coalesced?.length ? coalesced : [native]) {
      addPoint(point);
      if (!activeRef.current || stopped.current) break;
    }
  }, [addPoint]);

  const endPointer = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
    if (activeRef.current?.pointerId !== event.pointerId) return;
    addPoint(event.nativeEvent);
    finishStroke();
  }, [addPoint, finishStroke]);

  const clear = useCallback(() => {
    timeoutGeneration.current += 1;
    activeRef.current?.livePath.remove();
    activeRef.current = null;
    firstTouch.current = null;
    pointCount.current = 0;
    stopped.current = false;
    committedRef.current = [];
    setCommitted([]);
    setStopLine(null);
    onStart(null);
    onChange([]);
  }, [onChange, onStart]);

  useEffect(() => () => {
    timeoutGeneration.current += 1;
    activeRef.current?.livePath.remove();
    activeRef.current = null;
  }, []);

  return (
    <div className="contents">
      <svg
        ref={svgRef}
        data-sketch-pad
        viewBox={`0 0 ${ROUGH_SKETCH_MAX_COORDINATE} ${ROUGH_SKETCH_MAX_COORDINATE}`}
        role="img"
        aria-label="Your sheet"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        className="on-paper relative mx-auto mt-4 aspect-square w-[calc(100%-2rem)] flex-[1_0_100%] overflow-hidden rounded-[0.5rem] bg-paper card-shadow touch-pinch-zoom select-none"
      >
        {committed.map((stroke, index) => (
          <path
            key={index}
            data-stroke={index}
            d={strokePath(stroke.points)}
            fill="none"
            stroke={YOU}
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
      </svg>
      {stopLine && <p className="basis-full px-5 text-center text-sm text-muted-foreground">{stopLine}</p>}
      <button
        type="button"
        onClick={clear}
        disabled={disabled}
        className="min-h-11 flex-auto whitespace-nowrap rounded-full px-4 font-title text-[0.969rem] ring-1 ring-inset ring-border disabled:opacity-50"
      >
        Clear
      </button>
    </div>
  );
});

/** A sent sheet, replayed one stroke at a time when it first arrives. */
export const SketchView = memo(function SketchView({ strokes, pen, replay, onReplayEnd, label, className }: SketchViewProps) {
  const reduce = useReducedMotion();
  const shouldReplay = replay && !reduce;
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const steps = replayPlan(strokes);
  const stepsRef = useRef(steps);
  const cursor = useRef(0);
  const knownStrokeCount = useRef(replay ? 0 : strokes.length);
  const running = useRef(false);
  const generation = useRef(0);
  const animation = useRef<Animation | null>(null);
  const previousReplay = useRef(false);
  const replayEnd = useRef(onReplayEnd);
  const startChain = useRef<() => void>(() => undefined);
  const color = pen === "YOU" ? YOU : THEM;
  stepsRef.current = steps;
  replayEnd.current = onReplayEnd;

  startChain.current = () => {
    if (!shouldReplay || running.current) return;
    running.current = true;
    const currentGeneration = generation.current;
    void (async () => {
      while (currentGeneration === generation.current && cursor.current < stepsRef.current.length) {
        const index = cursor.current;
        const step = stepsRef.current[index];
        const path = paths.current[index];
        if (!step || !path) break;
        if (typeof path.animate !== "function") {
          path.style.strokeDashoffset = "0";
          cursor.current += 1;
          continue;
        }
        const previous = stepsRef.current[index - 1];
        const delay = previous ? Math.max(0, step.delay - previous.delay - previous.duration) : 0;
        const current = path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: step.duration,
          delay,
          easing: "linear",
          fill: "both",
        });
        animation.current = current;
        try {
          await current.finished;
        } catch {
          // A skipped replay cancels its one active stroke.
        }
        if (currentGeneration !== generation.current) return;
        cursor.current += 1;
        animation.current = null;
      }
      if (currentGeneration !== generation.current) return;
      running.current = false;
      replayEnd.current();
    })();
  };

  useEffect(() => {
    if (!shouldReplay) {
      generation.current += 1;
      animation.current?.cancel();
      animation.current = null;
      running.current = false;
      if (previousReplay.current) {
        cursor.current = stepsRef.current.length;
        knownStrokeCount.current = stepsRef.current.length;
      }
      previousReplay.current = false;
      for (const path of paths.current) {
        if (path) path.style.strokeDashoffset = "0";
      }
      return;
    }
    if (!previousReplay.current) {
      generation.current += 1;
      if (knownStrokeCount.current >= stepsRef.current.length) cursor.current = 0;
      else cursor.current = knownStrokeCount.current;
      for (const [index, path] of paths.current.entries()) {
        if (path) path.style.strokeDashoffset = index < cursor.current ? "0" : "1";
      }
    }
    previousReplay.current = true;
    startChain.current();
  }, [shouldReplay, strokes.length]);

  useEffect(() => () => {
    generation.current += 1;
    animation.current?.cancel();
  }, []);

  return (
    <svg
      viewBox={`0 0 ${ROUGH_SKETCH_MAX_COORDINATE} ${ROUGH_SKETCH_MAX_COORDINATE}`}
      role="img"
      aria-label={label}
      className={cn("on-paper aspect-square", className)}
    >
      {strokes.map((stroke, index) => (
        <path
          key={index}
          ref={(node) => { paths.current[index] = node; }}
          d={strokePath(stroke.points)}
          pathLength={1}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={shouldReplay ? "1 2" : undefined}
          strokeDashoffset={shouldReplay ? 1 : undefined}
        />
      ))}
    </svg>
  );
});
