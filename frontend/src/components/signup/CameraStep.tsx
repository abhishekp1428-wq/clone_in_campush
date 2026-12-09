import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { livenessService } from "@/services";
import { describeError, isApiError } from "@/services/api";
import type { Move } from "@/lib/faceChallenge";
import type { LivenessOutcome, LivenessSession } from "@/services/liveness/LivenessService";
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
/** A photo is sent at most this many times, this far apart. */
const SEND_TRIES = 2;
const RESEND_AFTER_MS = 800;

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
 * the oval; then the server starts a check and picks its three moves, which it
 * reveals one at a time: each photo goes to the server as it's taken, and the
 * answer is the next move. After the last, the server decides, records its
 * decision and drops the photos. Only the server's decision counts.
 */
export function CameraStep({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { completeHumanVerification } = useApp();
  const [phase, setPhase] = useState<Phase>(() => (cameraAvailable() ? { kind: "check" } : { kind: "unsupported" }));
  // Each try is a fresh camera, guide and session.
  const [attempt, setAttempt] = useState(0);
  const [session, setSession] = useState<LivenessSession | null>(null);
  const sessionRequest = useRef<Promise<LivenessSession> | null>(null);
  const mounted = useRef(true);
  /** This try's sends; a new try stops the last one's. */
  const inflight = useRef<AbortController | null>(null);
  const decided = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    mounted.current = true;
    inflight.current = new AbortController();
    return () => {
      mounted.current = false;
      inflight.current?.abort();
    };
  }, []);

  const again = useCallback(() => {
    inflight.current?.abort();
    inflight.current = new AbortController();
    decided.current = false;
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

  /** The server's decision, whichever step it came with. */
  const settle = useCallback(
    (outcome: LivenessOutcome) => {
      decided.current = true;
      if (outcome.status === "succeeded") {
        completeHumanVerification();
        setPhase({ kind: "passed" });
      } else if (outcome.status === "expired") {
        setPhase({ kind: "expired" });
      } else {
        setPhase({ kind: "failed", hint: failureHint(outcome.reason) });
      }
    },
    [completeHumanVerification],
  );

  /**
   * Sends one photo of this try's check. A dropped connection or a busy server
   * gets one more go: the server may have the photo already, and then it says
   * again what's next. Resolves to the next move, or `null` once decided.
   */
  const sendStep = useCallback(
    async (checked: LivenessSession, step: number, photo: string): Promise<Move | null> => {
      const signal = inflight.current?.signal;
      for (let tries = 1; ; tries++) {
        try {
          const answer = await livenessService.step(checked.id, step, photo, signal);
          if (signal?.aborted || !mounted.current) return null;
          if (answer.status === "next") return answer.move;
          settle(answer);
          return null;
        } catch (error) {
          if (signal?.aborted || !mounted.current) return null;
          const resend = !isApiError(error) || error.isRetryable || error.code === "liveness_in_progress";
          if (resend && tries < SEND_TRIES) {
            await new Promise((resolve) => window.setTimeout(resolve, RESEND_AFTER_MS));
            continue;
          }
          decided.current = true;
          setPhase({ kind: "error", message: describeError(error), retry: again });
          return null;
        }
      }
    },
    [again, settle],
  );

  const photo = useCallback(
    (step: number, taken: string) => (session ? sendStep(session, step, taken) : Promise.resolve(null)),
    [sendStep, session],
  );

  // Every photo is with the server: wait for its decision, unless it's in already.
  const finished = useCallback(() => {
    if (decided.current) return;
    setPhase({ kind: "processing", slow: false });
    window.setTimeout(() => {
      setPhase((now) => (now.kind === "processing" ? { ...now, slow: true } : now));
    }, SLOW_AFTER_MS);
  }, []);

  // Local development only: the server's stand-in passes every photo, so the
  // steps are walked with placeholders.
  const skip = useCallback(() => {
    setPhase({ kind: "starting" });
    requestSession().then(
      async (started) => {
        for (let step = 0; step <= started.moves; step++) {
          if ((await sendStep(started, step, btoa(`local-${step}`))) === null) return;
        }
      },
      () => {},
    );
  }, [requestSession, sendStep]);

  const body = (): ReactNode => {
    switch (phase.kind) {
      case "check":
        return (
          <LiveCheck
            key={attempt}
            session={session}
            onReady={() => void requestSession().catch(() => {})}
            onPhoto={photo}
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
