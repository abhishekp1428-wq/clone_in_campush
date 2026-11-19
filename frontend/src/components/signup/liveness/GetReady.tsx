import { motion, useReducedMotion } from "framer-motion";
import { Check, Loader2 } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { StampCountdown } from "@/components/ui/StampCountdown";
import { INSTRUCTION_TEXT, ovalFor, type Checks, type Size } from "@/lib/faceGuide";
import { cn } from "@/lib/utils";
import { CameraDenied } from "../CameraDenied";
import { CameraTrouble, Notice } from "./CameraTrouble";
import { useCamera } from "./useCamera";
import { useFaceGuide } from "./useFaceGuide";

/** If the guide hasn't seen them ready by now, let them start without it. */
export const START_ANYWAY_AFTER_MS = 12_000;
/** Each number of the 3·2·1: long enough to settle into the pose. */
const COUNT_STEP_MS = 700;

const CHIPS: readonly { key: keyof Checks; label: string }[] = [
  { key: "oneFace", label: "One face" },
  { key: "distance", label: "Distance" },
  { key: "light", label: "Light" },
];

interface GetReadyProps {
  /** The countdown started: time to ask the server for a session. */
  onCountdownStart: () => void;
  /** The face moved away before the countdown ended. */
  onCountdownCancel: () => void;
  /** The countdown ended; the camera has already been let go. */
  onCounted: () => void;
}

/** The camera frame's size on screen, for the oval and the face mapping. */
function useSize(element: HTMLElement | null): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      setSize((now) => (now?.width === width && now.height === height ? now : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return size;
}

/**
 * Step 1 of 2: the student's own camera, with a guide that reacts to their face
 * before Amazon's check starts. When they're aligned and still, a 3·2·1; when
 * it ends, the camera is let go so Amazon's component can open its own.
 */
export function GetReady({ onCountdownStart, onCountdownCancel, onCounted }: GetReadyProps) {
  const reduce = useReducedMotion();
  const maskId = useId();
  const camera = useCamera();
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const display = useSize(frame);
  const live = camera.status === "live";
  const guide = useFaceGuide(video, display, live);
  const state = guide.kind === "guiding" ? guide.state : null;

  // null, or who started the countdown: the guide (and the guide can call it
  // off), or the student by hand (and only a camera problem can).
  const [counting, setCounting] = useState<null | "guide" | "hand">(null);
  const [round, setRound] = useState(0);
  const [offerStart, setOfferStart] = useState(false);

  const callbacks = useRef({ onCountdownStart, onCountdownCancel, onCounted });
  useEffect(() => {
    callbacks.current = { onCountdownStart, onCountdownCancel, onCounted };
  });

  useEffect(() => {
    if (video) video.srcObject = camera.stream;
  }, [video, camera.stream]);

  const begin = useCallback((by: "guide" | "hand") => {
    setCounting(by);
    setRound((n) => n + 1);
    callbacks.current.onCountdownStart();
  }, []);

  const ready = state?.ready === true;
  const shown = state?.shown;
  useEffect(() => {
    if (counting === null) {
      if (live && ready) begin("guide");
      return;
    }
    const lost = !live || (counting === "guide" && shown !== "ready");
    if (lost) {
      setCounting(null);
      callbacks.current.onCountdownCancel();
    }
  }, [counting, live, ready, shown, begin]);

  useEffect(() => {
    if (!live || offerStart) return;
    const timer = window.setTimeout(() => setOfferStart(true), START_ANYWAY_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [live, offerStart]);

  const counted = useCallback(() => {
    camera.release();
    callbacks.current.onCounted();
  }, [camera]);

  if (camera.status === "denied") return <CameraDenied onRetry={camera.retry} />;
  if (camera.status === "busy" || camera.status === "missing") {
    return <CameraTrouble status={camera.status} onRetry={camera.retry} />;
  }

  const oval = ovalFor(display ?? { width: 0, height: 0 });
  const aligned = state !== null && state.shown === "ready";
  const showStartAnyway = counting === null && live && (guide.kind === "unavailable" || offerStart);
  const instruction =
    guide.kind === "unavailable"
      ? "Fit your face in the oval, then start."
      : state
        ? INSTRUCTION_TEXT[state.shown]
        : "Getting the guide ready…";

  return (
    <div ref={setFrame} className="absolute inset-0 overflow-hidden bg-ink">
      <video
        ref={setVideo}
        autoPlay
        muted
        playsInline
        aria-label="Your camera preview"
        className={cn(
          "h-full w-full -scale-x-100 object-cover transition-opacity duration-300",
          live ? "opacity-100" : "opacity-0",
        )}
      />

      {!live && (
        <Notice
          title={camera.status === "asking" ? "Allow the camera when your phone asks." : "Starting your camera…"}
        />
      )}

      {live && display && (
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox={`0 0 ${display.width} ${display.height}`}
        >
          <defs>
            <mask id={maskId}>
              <rect width={display.width} height={display.height} fill="white" />
              <ellipse cx={oval.cx} cy={oval.cy} rx={oval.width / 2} ry={oval.height / 2} fill="black" />
            </mask>
            <clipPath id={`${maskId}-clip`}>
              <ellipse cx={oval.cx} cy={oval.cy} rx={oval.width / 2} ry={oval.height / 2} />
            </clipPath>
          </defs>
          {/* Outside the oval the picture is dimmed, not blurred: solid aubergine over it. */}
          <rect
            width={display.width}
            height={display.height}
            fill="hsl(var(--ink))"
            fillOpacity={0.74}
            mask={`url(#${maskId})`}
          />
          {aligned && !reduce && (
            <g clipPath={`url(#${maskId}-clip)`}>
              <motion.g
                initial={{ y: oval.cy - oval.height / 2 }}
                animate={{ y: [oval.cy - oval.height / 2, oval.cy + oval.height / 2] }}
                transition={{ duration: 1.8, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" }}
              >
                <rect x={oval.cx - oval.width / 2} y={-1} width={oval.width} height={2} fill="hsl(var(--success))" opacity={0.7} />
              </motion.g>
            </g>
          )}
          <ellipse
            cx={oval.cx}
            cy={oval.cy}
            rx={oval.width / 2}
            ry={oval.height / 2}
            fill="none"
            stroke={aligned ? "hsl(var(--success))" : "hsl(var(--paper))"}
            strokeOpacity={aligned ? 1 : 0.85}
            strokeWidth={aligned ? 3 : 2.5}
            strokeDasharray={aligned ? undefined : "10 9"}
          />
          {/* The hold: a ring that fills while they keep still. Turned a
              quarter so it fills from the top, so its radii are swapped. */}
          <ellipse
            cx={oval.cx}
            cy={oval.cy}
            rx={oval.height / 2 + 9}
            ry={oval.width / 2 + 9}
            fill="none"
            stroke="hsl(var(--success))"
            strokeWidth={4}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - (state?.hold ?? 0)}
            transform={`rotate(-90 ${oval.cx} ${oval.cy})`}
            opacity={state && state.hold > 0 ? 1 : 0}
          />
        </svg>
      )}

      {counting !== null && display && (
        <div
          className="absolute inset-x-0"
          style={{ top: oval.cy - oval.height / 2, height: oval.height }}
        >
          <StampCountdown
            key={round}
            onDone={counted}
            stepMs={COUNT_STEP_MS}
            label="Starting the check"
            className="text-[8rem] text-paper"
          />
        </div>
      )}

      {live && (
        <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="-rotate-[0.6deg] rounded-[1.1rem] bg-paper px-5 pb-4 pt-4 text-ink card-shadow">
            <p
              role="status"
              aria-live="polite"
              className="flex min-h-[2.25rem] items-center gap-2 font-title text-xl leading-tight"
            >
              {guide.kind === "loading" && <Loader2 aria-hidden className="h-5 w-5 shrink-0 animate-spin" />}
              {counting !== null ? "Hold still…" : instruction}
            </p>
            {state && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="Checks">
                {CHIPS.map(({ key, label }) => {
                  const met = state.checks[key];
                  return (
                    <li
                      key={key}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[0.5rem] px-2.5 py-1 text-[0.85rem] font-semibold odd:-rotate-1 even:rotate-1",
                        met ? "bg-ink text-paper" : "text-muted-foreground ring-1 ring-ink/25",
                      )}
                    >
                      {met && <Check aria-hidden className="h-3.5 w-3.5" strokeWidth={3} />}
                      {label}
                      <span className="sr-only">{met ? ": done" : ": not yet"}</span>
                    </li>
                  );
                })}
              </ul>
            )}
            {showStartAnyway && (
              <button
                type="button"
                onClick={() => begin("hand")}
                className="mt-2 min-h-11 text-sm font-semibold text-ink underline underline-offset-4"
              >
                Start anyway
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
