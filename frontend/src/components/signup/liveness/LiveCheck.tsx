import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Eye, Laugh, Loader2, Smile } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChallengeTracker, type ChallengeState, type Failure, type Hint, type Move } from "@/lib/faceChallenge";
import { INSTRUCTION_TEXT, ovalFor, type Checks, type Size } from "@/lib/faceGuide";
import { cn } from "@/lib/utils";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { CameraDenied } from "../CameraDenied";
import { CameraTrouble, Notice } from "./CameraTrouble";
import { Trouble } from "./Outcome";
import { useCamera } from "./useCamera";
import { useFaceTracking, type TrackedFrame } from "./useFaceTracking";

const CHIPS: readonly { key: keyof Checks; label: string }[] = [
  { key: "oneFace", label: "One face" },
  { key: "distance", label: "Distance" },
  { key: "light", label: "Light" },
];

const MOVE_TEXT: Record<Move, string> = {
  turn_left: "Turn your head to your left",
  turn_right: "Turn your head to your right",
  blink: "Blink slowly",
  smile: "Give us a big smile",
  look_up: "Tilt your head up",
  look_down: "Tilt your head down",
  open_mouth: "Open your mouth wide",
};

const MOVE_ICON: Record<Move, typeof Eye> = {
  turn_left: ArrowLeft,
  turn_right: ArrowRight,
  blink: Eye,
  smile: Smile,
  look_up: ArrowUp,
  look_down: ArrowDown,
  open_mouth: Laugh,
};

/** Where the moving arrow sits for a move that has a direction, as the student sees themselves. */
const ARROW: Partial<Record<Move, "left" | "right" | "up" | "down">> = {
  turn_left: "left",
  turn_right: "right",
  look_up: "up",
  look_down: "down",
};

const ARROW_ICON = { left: ArrowLeft, right: ArrowRight, up: ArrowUp, down: ArrowDown } as const;

const HINT_TEXT: Record<Exclude<Hint, null>, string> = {
  closer: "Move a little closer",
  relax: "Relax your face for a moment",
  openEyes: "Keep your eyes open",
  lookStraight: "Look straight at the camera",
};

/** A short tap on phones that can, when each move is caught. */
const buzz = () => {
  try {
    navigator.vibrate?.(35);
  } catch {
    // Not every browser lets a page vibrate; the tick on screen is enough.
  }
};

interface LiveCheckProps {
  /** The server's check, once asked for; its moves run when it's here. */
  session: LivenessSession | null;
  /** The student is in place: ask the server for a check (called once). */
  onReady: () => void;
  /**
   * Sends one photo (step 0 looks straight at the camera). Resolves to the next
   * move to show, or `null` once the server has decided or the send failed:
   * either way the parent takes it from there.
   */
  onPhoto: (step: number, photo: string) => Promise<Move | null>;
  /** Every photo was taken and sent. The camera is already off. */
  onFinished: () => void;
  /** The moves couldn't be finished. The camera is already off. */
  onFailed: (reason: Failure) => void;
  /** Local development only: finish without the camera. */
  onSkip?: () => void;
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
 * The whole check on one camera: the guide gets the student into the oval;
 * once they're there, the server's check is asked for. A photo looking
 * straight at the camera goes to the server, which answers with the first
 * move; each move is caught as a photo and sent, and the server answers with
 * the next. After the last, the server decides.
 */
export function LiveCheck({ session, onReady, onPhoto, onFinished, onFailed, onSkip }: LiveCheckProps) {
  const reduce = useReducedMotion();
  const maskId = useId();
  const camera = useCamera();
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const display = useSize(frame);
  const live = camera.status === "live";

  const [challenge, setChallenge] = useState<ChallengeState | null>(null);
  const tracker = useRef<ChallengeTracker | null>(null);
  const sent = useRef(0);
  const ended = useRef(false);
  const callbacks = useRef({ onReady, onPhoto, onFinished, onFailed });
  useEffect(() => {
    callbacks.current = { onReady, onPhoto, onFinished, onFailed };
  });

  useEffect(() => {
    if (!session || tracker.current) return;
    tracker.current = new ChallengeTracker(session.moves, performance.now());
    sent.current = 0;
  }, [session]);

  const { release } = camera;
  const onFrame = useCallback(
    (tracked: TrackedFrame, now: number) => {
      if (!tracker.current || ended.current) return;
      const current = tracker.current;
      const state = current.update(tracked.sample, now);
      if (state.stage !== "failed" && state.capture) {
        const step = sent.current++;
        if (step > 0) buzz();
        void callbacks.current.onPhoto(step, tracked.photo()).then((move) => {
          if (move) current.reveal(move);
        });
      }
      setChallenge(state);
      if (state.stage === "done" || state.stage === "failed") {
        ended.current = true;
        release();
        if (state.stage === "done") callbacks.current.onFinished();
        else callbacks.current.onFailed(state.reason);
      }
    },
    [release],
  );

  const tracking = useFaceTracking(video, display, live, onFrame);
  const guide = tracking.kind === "guiding" ? tracking.state : null;

  useEffect(() => {
    if (video) video.srcObject = camera.stream;
  }, [video, camera.stream]);

  const [asked, setAsked] = useState(false);
  const ask = useCallback(() => {
    setAsked(true);
    callbacks.current.onReady();
  }, []);
  const ready = live && guide?.ready === true;
  useEffect(() => {
    if (!asked && ready) ask();
  }, [asked, ready, ask]);

  if (camera.status === "denied") return <CameraDenied onRetry={camera.retry} />;
  if (camera.status === "busy" || camera.status === "missing") {
    return <CameraTrouble status={camera.status} onRetry={camera.retry} />;
  }
  if (tracking.kind === "unavailable") {
    return (
      <Trouble
        title="The check couldn't start."
        body="Part of it didn't download, or this browser can't run it. Check your connection, then try again."
        action={{ label: "Try again", onClick: () => window.location.reload() }}
      >
        {onSkip && <SkipButton onSkip={onSkip} className="text-paper" />}
      </Trouble>
    );
  }

  const oval = ovalFor(display ?? { width: 0, height: 0 });
  const moving = challenge?.stage === "move" || challenge?.stage === "settle";
  const waiting = challenge?.stage === "waiting";
  const index = moving || waiting ? challenge.index : -1;
  const move = moving ? challenge.move : null;
  const caught = challenge?.stage === "settle" || challenge?.stage === "done";
  const aligned = caught || moving || waiting || guide?.shown === "ready";
  const lostFace = guide !== null && (guide.shown === "noFace" || guide.shown === "manyFaces");
  const ring =
    challenge?.stage === "move" ? challenge.progress : caught ? 1 : session ? 0 : (guide?.hold ?? 0);

  const instruction = (() => {
    if (tracking.kind === "loading" && !challenge) return "Getting the check ready…";
    if (!session) return asked ? "Hold still…" : guide ? INSTRUCTION_TEXT[guide.shown] : "";
    if (lostFace && guide) return INSTRUCTION_TEXT[guide.shown];
    if (!challenge || challenge.stage === "straight") {
      const hint = challenge?.stage === "straight" ? challenge.hint : null;
      return hint ? HINT_TEXT[hint] : "Look straight at the camera";
    }
    if (challenge.stage === "waiting") return "Hold still…";
    if (challenge.stage === "move") return challenge.hint ? HINT_TEXT[challenge.hint] : MOVE_TEXT[challenge.move];
    if (challenge.stage === "settle") {
      if (challenge.back) return "Nice.";
      return challenge.move === "blink" ? "Open your eyes" : "Now back to the middle";
    }
    return "Checking…";
  })();

  const Icon = move ? MOVE_ICON[move] : null;
  const arrowSide = move ? (ARROW[move] ?? null) : null;
  const ArrowIcon = arrowSide ? ARROW_ICON[arrowSide] : null;
  const sideways = arrowSide === "left" || arrowSide === "right";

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
          </defs>
          {/* Outside the oval the picture is dimmed, not blurred: solid aubergine over it. */}
          <rect
            width={display.width}
            height={display.height}
            fill="hsl(var(--ink))"
            fillOpacity={0.74}
            mask={`url(#${maskId})`}
          />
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
          {/* The ring that fills: the hold while getting into place, then
              each move as it happens. Turned a quarter so it fills from the
              top, so its radii are swapped. */}
          <ellipse
            cx={oval.cx}
            cy={oval.cy}
            rx={oval.height / 2 + 9}
            ry={oval.width / 2 + 9}
            fill="none"
            stroke="hsl(var(--success))"
            strokeWidth={5}
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - ring}
            transform={`rotate(-90 ${oval.cx} ${oval.cy})`}
            opacity={ring > 0 ? 1 : 0}
            style={{ transition: reduce ? undefined : "stroke-dashoffset 120ms linear" }}
          />
        </svg>
      )}

      {live && display && arrowSide && ArrowIcon && challenge?.stage === "move" && (
        <motion.div
          key={`${index}-${arrowSide}`}
          aria-hidden
          className="pointer-events-none absolute flex h-16 w-16 items-center justify-center rounded-full bg-paper text-ink card-shadow"
          style={
            sideways
              ? {
                  top: oval.cy - 32,
                  left: arrowSide === "left" ? Math.max(8, oval.cx - oval.width / 2 - 72) : undefined,
                  right: arrowSide === "right" ? Math.max(8, oval.cx - oval.width / 2 - 72) : undefined,
                }
              : {
                  left: oval.cx - 32,
                  top:
                    arrowSide === "up"
                      ? Math.max(8, oval.cy - oval.height / 2 - 76)
                      : oval.cy + oval.height / 2 + 12,
                }
          }
          initial={{ opacity: 0 }}
          animate={
            reduce
              ? { opacity: 1 }
              : sideways
                ? { opacity: 1, x: arrowSide === "left" ? [0, -10, 0] : [0, 10, 0] }
                : { opacity: 1, y: arrowSide === "up" ? [0, -10, 0] : [0, 10, 0] }
          }
          transition={reduce ? { duration: 0.2 } : { duration: 1, repeat: Infinity, ease: "easeInOut" }}
        >
          <ArrowIcon className="h-8 w-8" strokeWidth={2.5} />
        </motion.div>
      )}

      {live && display && caught && (
        <div
          aria-hidden
          className="pointer-events-none absolute flex items-center justify-center"
          style={{ left: oval.cx - 36, top: oval.cy - 36, width: 72, height: 72 }}
        >
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-success text-ink">
            <Check className="h-10 w-10" strokeWidth={3} />
          </span>
        </div>
      )}

      {live && (
        <div className="absolute inset-x-0 bottom-0 z-20 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="rotate-[-0.6deg] rounded-[1.1rem] bg-paper px-5 pb-4 pt-4 text-ink card-shadow">
            {session && (
              <MoveDots
                total={session.moves}
                current={moving ? index : challenge?.stage === "done" ? session.moves - 1 : -1}
                done={challenge?.stage === "done" ? session.moves : caught ? index + 1 : Math.max(0, index)}
              />
            )}
            <p
              role="status"
              aria-live="polite"
              className="flex min-h-9 items-center gap-2 font-title text-xl leading-tight"
            >
              {(tracking.kind === "loading" || (asked && !session) || waiting) && (
                <Loader2 aria-hidden className="h-5 w-5 shrink-0 animate-spin" />
              )}
              {Icon && challenge?.stage === "move" && <Icon aria-hidden className="h-6 w-6 shrink-0" />}
              {instruction}
            </p>
            {guide && !session && (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="Checks">
                {CHIPS.map(({ key, label }) => {
                  const met = guide.checks[key];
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
            {onSkip && !session && <SkipButton onSkip={onSkip} />}
          </div>
        </div>
      )}
    </div>
  );
}

/** "Move 2 of 3", as marks that fill as each move is caught. The moves themselves come one at a time. */
function MoveDots({ total, current, done }: { total: number; current: number; done: number }) {
  const shown = Math.min(total, Math.max(1, current + 1));
  return (
    <p className="mb-1.5 flex items-center gap-2 text-[0.8rem] font-semibold text-muted-foreground">
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn("h-2 w-5 rounded-full", i < done ? "bg-success" : i === current ? "bg-ink" : "bg-ink/20")}
          />
        ))}
      </span>
      {current < 0 ? "Three quick moves" : `Move ${shown} of ${total}`}
    </p>
  );
}

function SkipButton({ onSkip, className = "text-ink" }: { onSkip: () => void; className?: string }): ReactNode {
  return (
    <button
      type="button"
      onClick={onSkip}
      className={cn("mt-2 min-h-11 text-sm font-semibold underline underline-offset-4", className)}
    >
      Finish without the camera (local only)
    </button>
  );
}
