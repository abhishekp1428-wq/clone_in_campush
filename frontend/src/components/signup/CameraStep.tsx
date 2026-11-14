import type { ErrorState } from "@aws-amplify/ui-react-liveness";
import { AlertCircle, Clock, Loader2, MonitorSmartphone } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { crashDetail, ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { cn } from "@/lib/utils";
import { livenessService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { useApp } from "@/state/useApp";
import { CameraDenied } from "./CameraDenied";
import { LocalDevCheck } from "./liveness/LocalDevCheck";

// AWS's liveness component (with its face-detection runtime) loads only here.
const RekognitionCheck = lazy(() => import("./liveness/RekognitionCheck"));

type Phase =
  | { kind: "preparing" }
  | { kind: "running"; session: LivenessSession }
  | { kind: "checking" }
  | { kind: "denied" }
  | { kind: "unsupported"; message: string }
  | { kind: "failed"; hint: string }
  | { kind: "expired" }
  | { kind: "error"; message: string; session: LivenessSession | null; canRetry: boolean };

const cameraAvailable = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function" &&
  window.isSecureContext;

const UNSUPPORTED_BROWSER =
  "This browser can't run the check. Open Campus Crush in Chrome, Safari or Edge on a phone or computer with a camera.";

/** What the student sees for each of the provider component's error states. */
function phaseForProviderError(state: ErrorState): Phase {
  switch (state) {
    case "CAMERA_ACCESS_ERROR":
    case "DEFAULT_CAMERA_NOT_FOUND_ERROR":
      return { kind: "denied" };
    case "CAMERA_FRAMERATE_ERROR":
      return {
        kind: "unsupported",
        message: "Your camera isn't fast enough for the check. Try another device.",
      };
    case "MOBILE_LANDSCAPE_ERROR":
      return { kind: "failed", hint: "Hold your phone upright, then try again." };
    case "FACE_DISTANCE_ERROR":
      return { kind: "failed", hint: "Move a little further from the camera and try again." };
    case "MULTIPLE_FACES_ERROR":
      return { kind: "failed", hint: "Make sure only your face is in the frame, then try again." };
    case "TIMEOUT":
    case "FRESHNESS_TIMEOUT":
      return { kind: "failed", hint: "Center your face in the oval and try again." };
    case "CONNECTION_TIMEOUT":
    case "SERVER_ERROR":
    case "RUNTIME_ERROR":
      return {
        kind: "error",
        message: "The connection to the verification service dropped. Try again.",
        session: null,
        canRetry: true,
      };
  }
}

/**
 * Why AWS's own component never got going, in words a student can act on. The
 * exact message is shown underneath for us; this line is for them.
 */
function checkFailureHint(error: Error | null): string {
  const message = error?.message ?? "";
  if (/import|module|chunk|fetch|network|load/i.test(message)) {
    return "Part of the check didn't download. Check your connection, then try again.";
  }
  return "It couldn't start on this device. Try again, or finish signing up on another phone.";
}

function startErrorPhase(error: unknown): Phase {
  if (isApiError(error) && error.code === "rate_limited") {
    return {
      kind: "error",
      message: "You've tried the check a lot today. Try again tomorrow.",
      session: null,
      canRetry: false,
    };
  }
  return { kind: "error", message: describeError(error), session: null, canRetry: true };
}

/**
 * The camera frame: a viewfinder, so it stays dark whatever is around it.
 *
 * It used to be `bg-foreground`, which is the aubergine of words on paper — but
 * in the app's own dark theme that token *is* the near-white cream, so the panel
 * came out pale with white text on it and the message all but disappeared.
 * `ink` and `paper` never swap, which is exactly what a camera surface needs.
 */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative mt-6 aspect-[3/4] w-full max-w-sm overflow-hidden rounded-[1.7rem] bg-ink ring-1 ring-paper/10 soft-shadow">
      {/* Viewfinder corners. The frame keeps the camera's shape in every state
          so nothing jumps when the check starts, which leaves a large empty
          panel in the states that have no picture; these say what it is. */}
      <span aria-hidden className="pointer-events-none absolute inset-5">
        {["left-0 top-0 border-l-2 border-t-2 rounded-tl-lg",
          "right-0 top-0 border-r-2 border-t-2 rounded-tr-lg",
          "left-0 bottom-0 border-l-2 border-b-2 rounded-bl-lg",
          "right-0 bottom-0 border-r-2 border-b-2 rounded-br-lg",
        ].map((corner) => (
          <span key={corner} className={cn("absolute h-7 w-7 border-paper/15", corner)} />
        ))}
      </span>
      {children}
    </div>
  );
}

function FrameMessage({
  icon,
  title,
  body,
  tone = "neutral",
}: {
  icon: ReactNode;
  title: string;
  body?: string;
  /** "trouble" marks the icon, so a problem reads as one at a glance. */
  tone?: "neutral" | "trouble";
}) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-7 text-center">
      <span
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-full",
          tone === "trouble" ? "bg-primary/15 text-primary" : "bg-paper/10 text-paper/80",
        )}
      >
        {icon}
      </span>
      <p className="text-balance text-base font-semibold text-paper" aria-live="polite">
        {title}
      </p>
      {body && (
        <p className="max-w-[32ch] text-pretty text-[0.8rem] leading-relaxed text-paper/70">
          {body}
        </p>
      )}
    </div>
  );
}

/**
 * The human check. The API starts a liveness session with the provider; the
 * provider's camera component runs the check; the API then asks the provider
 * for the verdict and records it. Only the API's decision counts.
 */
export function CameraStep({ onDone }: { onDone: () => void }) {
  const { completeHumanVerification } = useApp();
  const [phase, setPhase] = useState<Phase>(() =>
    cameraAvailable() ? { kind: "preparing" } : { kind: "unsupported", message: UNSUPPORTED_BROWSER },
  );
  const [attempt, setAttempt] = useState(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  const decisionRef = useRef<AbortController | null>(null);
  useEffect(() => () => decisionRef.current?.abort(), []);

  const passed = useCallback(() => {
    completeHumanVerification();
    onDoneRef.current();
  }, [completeHumanVerification]);

  // A new provider session for every attempt.
  useEffect(() => {
    if (!cameraAvailable()) return;
    let cancelled = false;
    setPhase({ kind: "preparing" });
    livenessService.startSession().then(
      (session) => {
        if (!cancelled) setPhase({ kind: "running", session });
      },
      (error: unknown) => {
        if (cancelled) return;
        if (isApiError(error) && error.code === "already_human_verified") passed();
        else setPhase(startErrorPhase(error));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, passed]);

  const decide = useCallback(
    async (session: LivenessSession) => {
      decisionRef.current?.abort();
      const controller = new AbortController();
      decisionRef.current = controller;
      setPhase({ kind: "checking" });
      try {
        const outcome = await livenessService.decide(session.id, controller.signal);
        if (controller.signal.aborted) return;
        if (outcome.status === "succeeded") passed();
        else if (outcome.status === "expired") setPhase({ kind: "expired" });
        else setPhase({ kind: "failed", hint: "No worries. Center your face and try again." });
      } catch (error) {
        if (controller.signal.aborted) return;
        // The check itself may have succeeded: retrying asks for the same decision again.
        setPhase({ kind: "error", message: describeError(error), session, canRetry: true });
      }
    },
    [passed],
  );

  const retry = () => {
    if (phase.kind === "error" && phase.session) void decide(phase.session);
    else setAttempt((n) => n + 1);
  };

  const retryButton = (label = "Try again") => (
    <div className="mt-4 text-center">
      <button
        type="button"
        onClick={retry}
        className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
      >
        {label}
      </button>
    </div>
  );

  const body = (): ReactNode => {
    switch (phase.kind) {
      case "running":
        if (phase.session.provider !== "aws_rekognition") {
          return <LocalDevCheck onFinished={() => void decide(phase.session)} />;
        }
        return (
          // AWS's component arrives with a megabyte of face-detection runtime and
          // downloads its model from Amazon's CDN when this step opens. Anything
          // in there that fails to load, or throws on a device it doesn't like,
          // used to escape to the app-wide boundary — so a camera problem during
          // sign-up replaced the entire app with "Something didn't load right."
          // and an offer to clear Duos the student has never had. It belongs
          // here, on the step that owns it, with the retry that starts a fresh
          // provider session.
          <ErrorBoundary
            resetKey={`check-${attempt}`}
            fallback={(reset, error) => {
              const detail = crashDetail(error);
              return (
                <>
                  <Frame>
                    <FrameMessage
                      icon={<AlertCircle className="h-6 w-6" />}
                      title="The check couldn't start."
                      body={checkFailureHint(error)}
                    />
                  </Frame>
                  <div className="mt-4 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        reset();
                        setAttempt((n) => n + 1);
                      }}
                      className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
                    >
                      Try again
                    </button>
                  </div>
                  {detail && (
                    <p className="mt-4 break-words text-center text-[0.7rem] leading-relaxed text-muted-foreground">
                      If it keeps happening, send us this: {detail}
                    </p>
                  )}
                </>
              );
            }}
          >
            <div className="mt-6 w-full max-w-sm overflow-hidden rounded-[1.7rem] ring-1 ring-black/5 soft-shadow">
              <Suspense
                fallback={
                  <div className="flex aspect-[3/4] flex-col items-center justify-center gap-3 bg-ink text-paper/80">
                    <Loader2 className="h-6 w-6 animate-spin" />
                    <p className="text-sm font-medium">Getting your check ready…</p>
                  </div>
                }
              >
                <RekognitionCheck
                  session={phase.session}
                  onFinished={() => void decide(phase.session)}
                  onError={(state) => setPhase(phaseForProviderError(state))}
                  onCancel={() => setAttempt((n) => n + 1)}
                />
              </Suspense>
            </div>
          </ErrorBoundary>
        );
      case "preparing":
        return (
          <Frame>
            <FrameMessage icon={<Loader2 className="h-6 w-6 animate-spin" />} title="Getting your check ready…" />
          </Frame>
        );
      case "checking":
        return (
          <Frame>
            <FrameMessage icon={<Loader2 className="h-6 w-6 animate-spin" />} title="Checking…" />
          </Frame>
        );
      case "denied":
        return (
          <Frame>
            <CameraDenied onRetry={() => setAttempt((n) => n + 1)} />
          </Frame>
        );
      case "unsupported":
        return (
          <Frame>
            <FrameMessage
              icon={<MonitorSmartphone className="h-6 w-6" />}
              tone="trouble"
              title="This device can't do the check."
              body={phase.message}
            />
          </Frame>
        );
      case "failed":
        return (
          <>
            <Frame>
              <FrameMessage
                icon={<AlertCircle className="h-6 w-6" />}
                title="We didn't catch that."
                body={phase.hint}
                tone="trouble"
              />
            </Frame>
            {retryButton()}
          </>
        );
      case "expired":
        return (
          <>
            <Frame>
              <FrameMessage
                icon={<Clock className="h-6 w-6" />}
                tone="trouble"
                title="That check timed out."
                body="Each check has to start within a few minutes. Start a new one."
              />
            </Frame>
            {retryButton()}
          </>
        );
      case "error":
        return (
          <>
            <Frame>
              <FrameMessage
                icon={<AlertCircle className="h-6 w-6" />}
                title="Something went wrong."
                body={phase.message}
                tone="trouble"
              />
            </Frame>
            {phase.canRetry && retryButton()}
          </>
        );
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">Quick verification</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Center your face and follow the on-screen guidance.
      </p>

      {body()}

      <p className="mt-auto pt-4 text-center text-[0.77rem] leading-relaxed text-muted-foreground">
        Your camera is used only for this verification step. It's not part of
        your public profile.
      </p>
    </div>
  );
}
