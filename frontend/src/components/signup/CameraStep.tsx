import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { livenessService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import type { LivenessSession } from "@/services/liveness/LivenessService";
import { useApp } from "@/state/useApp";
import { CheckScreen } from "./liveness/CheckScreen";
import { FAILURE_HINT, failureHint } from "./liveness/hints";
import { LiveCheck } from "./liveness/LiveCheck";
import { Passed, Processing, Starting, Trouble } from "./liveness/Outcome";

type Phase =
  | { kind: "check" }
  /** Local development's skip: waiting for the session to send no photos with. */
  | { kind: "starting" }
  | { kind: "processing"; slow: boolean }
  | { kind: "passed" }
  | { kind: "failed"; hint: string }
  | { kind: "expired" }
  | { kind: "unsupported" }
  | { kind: "error"; message: string; retry: (() => void) | null };

const cameraAvailable = () =>
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function" &&
  window.isSecureContext;

const UNSUPPORTED_BROWSER =
  "This browser can't run the check. Open Campus Crush in Chrome, Safari or Edge on a phone or computer with a camera.";

/** After this, the processing screen says it's still checking. */
const SLOW_AFTER_MS = 4000;

const TIPS = [
  "Face the light, not a window behind you.",
  "Hold the phone upright, at eye level.",
  "Make each move clearly: a real turn, a full blink, a wide smile.",
] as const;

function startErrorPhase(error: unknown, retry: () => void): Phase {
  if (isApiError(error) && error.code === "rate_limited") {
    return { kind: "error", message: "You've tried the check a lot today. Try again tomorrow.", retry: null };
  }
  return { kind: "error", message: describeError(error), retry };
}

/**
 * The human check, full screen, on one camera. The guide gets the student into
 * the oval; then the server starts a check and picks its three moves; the
 * phone catches each one as a photo and sends the photos; the server judges
 * them, records its decision and drops them. Only the server's decision counts.
 */
export function CameraStep({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { completeHumanVerification } = useApp();
  const [phase, setPhase] = useState<Phase>(() => (cameraAvailable() ? { kind: "check" } : { kind: "unsupported" }));
  // Each try is a fresh camera, guide and session.
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<LivenessSession | null>(null);
  const sessionRequest = useRef<Promise<LivenessSession> | null>(null);
  const mounted = useRef(true);
  const decision = useRef<AbortController | null>(null);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      decision.current?.abort();
    };
  }, []);

  const again = useCallback(() => {
    sessionRequest.current = null;
    setSession(null);
    setAttempt((n) => n + 1);
    setPhase({ kind: "check" });
  }, []);

  /** Asks the server for this try's check, once. */
  const requestSession = useCallback((): Promise<LivenessSession> => {
    if (sessionRequest.current) return sessionRequest.current;
    const request = livenessService.startSession();
    sessionRequest.current = request;
    request.then(
      (started) => {
        if (mounted.current && sessionRequest.current === request) setSession(started);
      },
      (error: unknown) => {
        if (!mounted.current || sessionRequest.current !== request) return;
        if (isApiError(error) && error.code === "already_human_verified") {
          completeHumanVerification();
          onDoneRef.current();
        } else {
          setPhase(startErrorPhase(error, again));
        }
      },
    );
    return request;
  }, [again, completeHumanVerification]);

  const decide = useCallback(
    async (checked: LivenessSession, photos: string[]) => {
      decision.current?.abort();
      const controller = new AbortController();
      decision.current = controller;
      setPhase({ kind: "processing", slow: false });
      const slow = window.setTimeout(() => {
        if (!controller.signal.aborted) {
          setPhase((now) => (now.kind === "processing" ? { ...now, slow: true } : now));
        }
      }, SLOW_AFTER_MS);
      try {
        const outcome = await livenessService.decide(checked.id, photos, controller.signal);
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
        // A dropped connection or a busy server: the check may even have been
        // decided, and sending the same photos again returns that decision.
        // Anything else won't change on a resend, so the retry is a new check.
        const resend =
          !isApiError(error) || error.isRetryable || error.code === "liveness_in_progress";
        setPhase({
          kind: "error",
          message: describeError(error),
          retry: resend ? () => void decide(checked, photos) : again,
        });
      } finally {
        window.clearTimeout(slow);
      }
    },
    [again, completeHumanVerification],
  );

  const finished = useCallback(
    (photos: string[]) => {
      if (session) void decide(session, photos);
    },
    [decide, session],
  );

  // Local development only: the server's stand-in passes a check with no photos.
  const skip = useCallback(() => {
    setPhase({ kind: "starting" });
    requestSession().then(
      (started) => void decide(started, []),
      () => {},
    );
  }, [decide, requestSession]);

  const body = (): ReactNode => {
    switch (phase.kind) {
      case "check":
        return (
          <LiveCheck
            key={attempt}
            session={session}
            onReady={() => void requestSession().catch(() => {})}
            onFinished={finished}
            onFailed={(reason) => setPhase({ kind: "failed", hint: FAILURE_HINT[reason] })}
            onSkip={import.meta.env.DEV ? skip : undefined}
          />
        );
      case "starting":
        return <Starting />;
      case "processing":
        return <Processing slow={phase.slow} />;
      case "passed":
        return <Passed onContinue={() => onDoneRef.current()} />;
      case "failed":
        return (
          <Trouble loud title="Not this time" body={phase.hint} tips={TIPS} action={{ label: "Try again", onClick: again }} />
        );
      case "expired":
        return (
          <Trouble
            title="That check timed out."
            body="The moves have to be done within a few minutes. Start a new check."
            action={{ label: "Start a new check", onClick: again }}
          />
        );
      case "unsupported":
        return <Trouble title="This device can't do the check." body={UNSUPPORTED_BROWSER} />;
      case "error": {
        const { retry } = phase;
        return (
          <Trouble
            title="Something went wrong."
            body={phase.message}
            action={retry ? { label: "Try again", onClick: retry } : undefined}
          />
        );
      }
    }
  };

  const closable = phase.kind !== "processing" && phase.kind !== "passed";
  return (
    <CheckScreen label={phase.kind === "check" ? "Live check" : undefined} onClose={closable ? onClose : undefined}>
      {body()}
    </CheckScreen>
  );
}
