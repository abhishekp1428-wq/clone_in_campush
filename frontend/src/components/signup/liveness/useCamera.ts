import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The front camera for the get-ready step.
 *
 * `paused`: the page was hidden (phone locked, another app opened), so the
 * camera was let go; it's asked for again when the page comes back. A camera
 * left running behind a locked screen is a privacy problem and, on Android,
 * often a frozen stream on return.
 */
export type CameraStatus = "asking" | "live" | "denied" | "missing" | "busy" | "paused";

/** Why getUserMedia failed, in the three cases a student can act on differently. */
export function cameraProblem(error: unknown): "denied" | "missing" | "busy" {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "missing";
  // NotReadableError: another app has the camera. AbortError and anything
  // else: the device couldn't start it. Either way, close things and retry.
  return "busy";
}

/** Small on purpose: the detector reads a downscaled frame, and Amazon asks for its own. */
const CONSTRAINTS: MediaStreamConstraints = {
  video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
  audio: false,
};

/**
 * Waits before asking again when the camera says it's busy or not there. A
 * camera the page itself let go a moment ago (the get-ready step handing over,
 * or coming back from Amazon's check) can still be closing, and for a few
 * hundred milliseconds that answers NotReadableError on Android, or even
 * NotFoundError (seen in Edge under load). A refusal is never retried.
 */
export const BUSY_RETRIES_MS = [400, 800, 1600] as const;

const stopAll = (stream: MediaStream | null) =>
  stream?.getTracks().forEach((track) => track.stop());

export function useCamera(): {
  status: CameraStatus;
  stream: MediaStream | null;
  retry: () => void;
  /** Lets the camera go for good, before Amazon's check opens its own. */
  release: () => void;
} {
  const [status, setStatus] = useState<CameraStatus>("asking");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mounted = useRef(false);
  const released = useRef(false);
  // Only the latest request may deliver a stream; an older one that arrives
  // late (after a retry, a hide, or unmounting) is stopped on arrival.
  const latest = useRef(0);

  const stop = useCallback(() => {
    stopAll(streamRef.current);
    streamRef.current = null;
    setStream(null);
  }, []);

  const retryTimer = useRef(0);

  const ask = useCallback(() => {
    const request = ++latest.current;
    window.clearTimeout(retryTimer.current);
    setStatus("asking");
    const current = () => mounted.current && !released.current && request === latest.current;
    const attempt = (tries: number) => {
      navigator.mediaDevices.getUserMedia(CONSTRAINTS).then(
        (next) => {
          if (!current()) {
            stopAll(next);
            return;
          }
          stopAll(streamRef.current);
          streamRef.current = next;
          setStream(next);
          setStatus("live");
        },
        (error: unknown) => {
          if (!current()) return;
          const problem = cameraProblem(error);
          const wait = BUSY_RETRIES_MS[tries];
          if (problem !== "denied" && wait !== undefined) {
            retryTimer.current = window.setTimeout(() => {
              if (current()) attempt(tries + 1);
            }, wait);
            return;
          }
          setStatus(problem);
        },
      );
    };
    attempt(0);
  }, []);

  const release = useCallback(() => {
    released.current = true;
    latest.current += 1;
    stop();
    setStatus("paused");
  }, [stop]);

  useEffect(() => {
    mounted.current = true;
    released.current = false;
    ask();
    const onVisibility = () => {
      if (released.current) return;
      if (document.visibilityState === "hidden") {
        latest.current += 1;
        stop();
        setStatus("paused");
      } else {
        ask();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      mounted.current = false;
      latest.current += 1;
      window.clearTimeout(retryTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [ask, stop]);

  return { status, stream, retry: ask, release };
}
