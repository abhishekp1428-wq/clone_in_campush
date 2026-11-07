import type { ErrorState } from "@aws-amplify/ui-react-liveness";
import { AlertCircle, Clock, Loader2, MonitorSmartphone } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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

/** The dark camera frame, with a centred message for every state that isn't the live check. */
function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="relative mt-6 aspect-[3/4] w-full max-w-sm overflow-hidden rounded-[1.7rem] bg-foreground ring-1 ring-black/5 soft-shadow">
      {children}
    </div>
  );
}

function FrameMessage({ icon, title, body }: { icon: ReactNode; title: string; body?: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
      {icon}
      <p className="text-base font-semibold text-white" aria-live="polite">
        {title}
      </p>
      {body && <p className="max-w-[30ch] text-xs leading-relaxed text-white/70">{body}</p>}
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
        return phase.session.provider === "aws_rekognition" ? (
          <div className="mt-6 w-full max-w-sm overflow-hidden rounded-[1.7rem] ring-1 ring-black/5 soft-shadow">
            <Suspense
              fallback={
                <div className="flex aspect-[3/4] flex-col items-center justify-center gap-3 bg-foreground text-white/80">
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
        ) : (
          <LocalDevCheck onFinished={() => void decide(phase.session)} />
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
              title="This device can't do the check."
              body={phase.message}
            />
          </Frame>
        );
      case "failed":
        return (
          <>
            <Frame>
              <FrameMessage icon={<AlertCircle className="h-6 w-6" />} title="We didn't catch that." body={phase.hint} />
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
              <FrameMessage icon={<AlertCircle className="h-6 w-6" />} title="Something went wrong." body={phase.message} />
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
