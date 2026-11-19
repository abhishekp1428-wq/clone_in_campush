import type { ErrorState } from "@aws-amplify/ui-react-liveness";
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { crashDetail } from "@/lib/crashDetail";
import { livenessService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { useApp } from "@/state/useApp";
import { CameraDenied } from "./CameraDenied";
import { CheckScreen } from "./liveness/CheckScreen";
import { GetReady } from "./liveness/GetReady";
import { LocalDevCheck } from "./liveness/LocalDevCheck";
import { Passed, Processing, Starting, Trouble } from "./liveness/Outcome";

// AWS's liveness component (with its face-detection runtime) loads only here.
const RekognitionCheck = lazy(() => import("./liveness/RekognitionCheck"));

type Phase =
  | { kind: "getReady" }
  /** The countdown ended before the session it asked for arrived. */
  | { kind: "starting" }
  | { kind: "live"; session: LivenessSession; attempt: number }
  | { kind: "processing"; session: LivenessSession; slow: boolean }
  | { kind: "passed" }
  | { kind: "failed"; hint: string }
  /** Amazon hadn't answered by the time the service stopped waiting. */
  | { kind: "pending"; session: LivenessSession }
  | { kind: "expired" }
  | { kind: "denied" }
  | { kind: "unsupported"; message: string }
  | { kind: "error"; message: string; session: LivenessSession | null; canRetry: boolean };

const cameraAvailable = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function" &&
  window.isSecureContext;

const UNSUPPORTED_BROWSER =
  "This browser can't run the check. Open Campus Crush in Chrome, Safari or Edge on a phone or computer with a camera.";

/** A held session with less than this left isn't worth starting Amazon's check on. */
const SESSION_MARGIN_MS = 30_000;
/**
 * Between our camera being let go and the check opening its own. Phones close
 * a camera asynchronously; opening it again at once can find it still busy.
 */
const HANDOVER_MS = 600;
/** After this, the processing screen says it's still checking. */
const SLOW_AFTER_MS = 4000;

const TIPS = [
  "Face the light, not a window behind you.",
  "Hold the phone upright, at eye level.",
  "Keep still while the colours flash.",
] as const;

/** What the student sees for each of the provider component's error states. */
function phaseForProviderError(state: ErrorState): Phase {
  switch (state) {
    case "CAMERA_ACCESS_ERROR":
      return { kind: "denied" };
    case "DEFAULT_CAMERA_NOT_FOUND_ERROR":
      // Our own camera was working a moment before, so this is the hand-over
      // catching the camera still closing, not a missing camera or a refusal.
      return {
        kind: "error",
        message: "The camera didn't start for the check in time. Try again.",
        session: null,
        canRetry: true,
      };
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

/** The server's reason for a failed check, in words a student can act on. */
function failureHint(reason: string | null): string {
  if (reason === "low_confidence") {
    return "Amazon couldn't be sure it was a live face. Good light and a steady phone usually fix it.";
  }
  return "The check didn't finish. It usually works on a second try.";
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

const LABELS: Partial<Record<Phase["kind"], string>> = {
  getReady: "Step 1 of 2 · Get ready",
  starting: "Step 2 of 2 · Live check",
  live: "Step 2 of 2 · Live check",
};

/**
 * The human check, full screen. Our get-ready camera guides the student into
 * the oval; its countdown asks the API for a liveness session (each one lasts
 * three minutes and counts against a daily limit, so none is started until the
 * student is ready); the provider's component runs the check; the API then
 * asks the provider for the verdict and records it. Only the API's decision
 * counts.
 */
export function CameraStep({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { completeHumanVerification } = useApp();
  const [phase, setPhase] = useState<Phase>(() =>
    cameraAvailable() ? { kind: "getReady" } : { kind: "unsupported", message: UNSUPPORTED_BROWSER },
  );
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const attempts = useRef(0);
  const mounted = useRef(true);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  // The session the countdown asked for: on its way, or held until used.
  // A session that reached Amazon's check is never held again.
  const pending = useRef<Promise<LivenessSession> | null>(null);
  const held = useRef<LivenessSession | null>(null);
  const decision = useRef<AbortController | null>(null);
  const handedOver = useRef(true);
  const handoverTimer = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      decision.current?.abort();
      window.clearTimeout(handoverTimer.current);
    };
  }, []);

  const goLive = useCallback((session: LivenessSession) => {
    held.current = null;
    attempts.current += 1;
    setPhase({ kind: "live", session, attempt: attempts.current });
  }, []);

  const usable = (session: LivenessSession | null): session is LivenessSession =>
    session !== null && session.expiresAt - Date.now() > SESSION_MARGIN_MS;

  const requestSession = useCallback(() => {
    if (usable(held.current) || pending.current) return;
    held.current = null;
    const request = livenessService.startSession();
    pending.current = request;
    request.then(
      (session) => {
        if (pending.current !== request) return;
        pending.current = null;
        held.current = session;
        if (mounted.current && phaseRef.current.kind === "starting" && handedOver.current) {
          goLive(session);
        }
      },
      (error: unknown) => {
        if (pending.current !== request) return;
        pending.current = null;
        if (!mounted.current) return;
        if (isApiError(error) && error.code === "already_human_verified") {
          completeHumanVerification();
          onDoneRef.current();
        } else {
          setPhase(startErrorPhase(error));
        }
      },
    );
  }, [completeHumanVerification, goLive]);

  // The countdown is over and our camera has been let go. The check opens once
  // the camera has had its moment and the session is here, whichever is last.
  const counted = useCallback(() => {
    setPhase({ kind: "starting" });
    requestSession();
    handedOver.current = false;
    window.clearTimeout(handoverTimer.current);
    handoverTimer.current = window.setTimeout(() => {
      handedOver.current = true;
      if (mounted.current && phaseRef.current.kind === "starting" && usable(held.current)) {
        goLive(held.current);
      }
    }, HANDOVER_MS);
  }, [goLive, requestSession]);

  const decide = useCallback(
    async (session: LivenessSession) => {
      decision.current?.abort();
      const controller = new AbortController();
      decision.current = controller;
      setPhase({ kind: "processing", session, slow: false });
      const slow = window.setTimeout(() => {
        if (!controller.signal.aborted) {
          setPhase((now) => (now.kind === "processing" ? { ...now, slow: true } : now));
        }
      }, SLOW_AFTER_MS);
      try {
        const outcome = await livenessService.decide(session.id, controller.signal);
        if (controller.signal.aborted) return;
        if (outcome.status === "succeeded") {
          completeHumanVerification();
          setPhase({ kind: "passed" });
        } else if (outcome.status === "expired") {
          setPhase({ kind: "expired" });
        } else {
          setPhase({ kind: "failed", hint: failureHint(outcome.reason) });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (isApiError(error) && error.code === "liveness_in_progress") {
          setPhase({ kind: "pending", session });
        } else {
          // The check itself may have succeeded: retrying asks for the same decision again.
          setPhase({ kind: "error", message: describeError(error), session, canRetry: true });
        }
      } finally {
        window.clearTimeout(slow);
      }
    },
    [completeHumanVerification],
  );

  const again = () => setPhase({ kind: "getReady" });

  const body = (): ReactNode => {
    switch (phase.kind) {
      case "getReady":
        return (
          <GetReady
            onCountdownStart={requestSession}
            onCountdownCancel={() => {}}
            onCounted={counted}
          />
        );
      case "starting":
        return <Starting />;
      case "live": {
        const { session } = phase;
        if (session.provider !== "aws_rekognition") {
          return <LocalDevCheck onFinished={() => void decide(session)} />;
        }
        return (
          // AWS's component arrives with a megabyte of face-detection runtime
          // and downloads its model from Amazon's CDN. Anything in there that
          // fails to load, or throws on a device it doesn't like, used to
          // escape to the app-wide boundary and replace the whole app. It
          // belongs here, on the step that owns it, with a way back to a fresh
          // provider session.
          <ErrorBoundary
            resetKey={`check-${phase.attempt}`}
            fallback={(_reset, error) => (
              <Trouble
                title="The check couldn't start."
                body={checkFailureHint(error)}
                action={{ label: "Try again", onClick: again }}
                detail={crashDetail(error)}
              />
            )}
          >
            <div className="flex h-full flex-col items-center justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
              <Suspense fallback={<Starting />}>
                <RekognitionCheck
                  session={session}
                  onFinished={() => void decide(session)}
                  onError={(state) => setPhase(phaseForProviderError(state))}
                  onCancel={again}
                />
              </Suspense>
              {/* Who runs the check. On phones AWS's own full-screen layer
                  covers this; on a computer it sits under the camera. */}
              <p className="mt-3 text-xs text-paper/70">Checked by Amazon Rekognition</p>
            </div>
          </ErrorBoundary>
        );
      }
      case "processing":
        return <Processing slow={phase.slow} />;
      case "passed":
        return <Passed onContinue={() => onDoneRef.current()} />;
      case "failed":
        return (
          <Trouble
            loud
            title="Not this time"
            body={phase.hint}
            tips={TIPS}
            action={{ label: "Try again", onClick: again }}
          />
        );
      case "pending": {
        const { session } = phase;
        return (
          <Trouble
            loud
            title="Still checking"
            body="Amazon hasn't sent your result yet. It usually arrives within a minute."
            action={{ label: "Check again", onClick: () => void decide(session) }}
          />
        );
      }
      case "expired":
        return (
          <Trouble
            title="That check timed out."
            body="Each check has to start within a few minutes. Start a new one."
            action={{ label: "Start a new check", onClick: again }}
          />
        );
      case "denied":
        return <CameraDenied onRetry={again} />;
      case "unsupported":
        return <Trouble title="This device can't do the check." body={phase.message} />;
      case "error": {
        const { session } = phase;
        return (
          <Trouble
            title="Something went wrong."
            body={phase.message}
            action={
              phase.canRetry
                ? { label: "Try again", onClick: () => (session ? void decide(session) : again()) }
                : undefined
            }
          />
        );
      }
    }
  };

  const awsRunning = phase.kind === "live" && phase.session.provider === "aws_rekognition";
  const closable = phase.kind !== "processing" && phase.kind !== "passed";

  return (
    <CheckScreen label={LABELS[phase.kind]} onClose={closable ? onClose : undefined} bare={awsRunning}>
      {body()}
    </CheckScreen>
  );
}
