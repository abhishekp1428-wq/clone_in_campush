import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  livenessService,
  type LivenessChallenge,
  type LivenessStep,
} from "@/services";
import { CameraDenied } from "./CameraDenied";

type CameraStatus = "requesting" | "live" | "denied" | "failed";

const STEP_TEXT: Record<LivenessStep, string> = {
  center: "Center your face",
  look: "Look at the camera",
  blink1: "Blink once",
  blink2: "Nice. One more.",
  more: "Almost there.",
  checking: "Checking…",
};

/** Progress dots lit for each stage (three blinks in total). */
const DOTS_LIT: Record<LivenessStep, number> = {
  center: 0,
  look: 0,
  blink1: 1,
  blink2: 2,
  more: 3,
  checking: 3,
};

export function CameraStep({ onDone }: { onDone: () => void }) {
  const reduce = useReducedMotion();
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [step, setStep] = useState<LivenessStep>("center");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const challengeRef = useRef<LivenessChallenge | null>(null);
  const mounted = useRef(false);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const startChallenge = useCallback((stream: MediaStream) => {
    challengeRef.current?.cancel();
    setStep("center");
    setStatus("live");
    challengeRef.current = livenessService.runChallenge(stream, {
      onStep: setStep,
      onPass: () => onDoneRef.current(),
      onFail: () => setStatus("failed"),
    });
  }, []);

  const request = useCallback(async () => {
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      // The student may have left while the permission prompt was open.
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      stream
        .getVideoTracks()[0]
        ?.addEventListener("ended", () => challengeRef.current?.fail());
      startChallenge(stream);
    } catch {
      if (mounted.current) setStatus("denied");
    }
  }, [startChallenge]);

  useEffect(() => {
    mounted.current = true;
    void request();
    return () => {
      mounted.current = false;
      challengeRef.current?.cancel();
      stopStream();
    };
  }, [request, stopStream]);

  // Attach the stream once the video element is mounted.
  useEffect(() => {
    if (status === "live" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [status]);

  const retry = () => {
    const stream = streamRef.current;
    if (stream?.getVideoTracks().some((track) => track.readyState === "live")) {
      startChallenge(stream);
    } else {
      stopStream();
      void request();
    }
  };

  const showCamera = status === "live" || status === "failed";

  return (
    <div className="flex flex-1 flex-col">
      <h1 className="font-display text-3xl leading-tight">Quick verification</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Center your face and follow the on-screen guidance.
      </p>

      <div className="relative mt-6 aspect-[3/4] w-full max-w-sm overflow-hidden rounded-[1.7rem] bg-foreground ring-1 ring-black/5 soft-shadow">
        {showCamera && (
          <>
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              aria-label="Your camera preview"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15" />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <motion.div
                animate={
                  reduce || step === "checking" || status === "failed"
                    ? {}
                    : { scale: [1, 1.05, 1], opacity: [0.85, 1, 0.85] }
                }
                transition={{
                  duration: 2.8,
                  repeat: Infinity,
                  ease: "easeInOut",
                }}
                className={cn(
                  "h-40 w-40 rounded-full border-2 transition-colors duration-500",
                  step === "checking" ? "border-white/25" : "border-white/60",
                )}
              />
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-center p-5 text-center">
              <AnimatePresence mode="wait">
                <motion.p
                  key={step + status}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  aria-live="polite"
                  className="text-base font-semibold text-white"
                >
                  {status === "failed" ? "We didn't catch that." : STEP_TEXT[step]}
                </motion.p>
              </AnimatePresence>
              <div className="mt-3 flex gap-2">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-2 w-2 rounded-full transition-all duration-300",
                      i < DOTS_LIT[step] && status !== "failed"
                        ? "scale-110 bg-white"
                        : "bg-white/30",
                    )}
                  />
                ))}
              </div>
            </div>
          </>
        )}
        {status === "requesting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-sm font-medium">Starting your camera…</p>
          </div>
        )}
        {status === "denied" && <CameraDenied onRetry={() => void request()} />}
      </div>

      {status === "failed" && (
        <div className="mt-4 text-center">
          <p className="text-xs leading-relaxed text-muted-foreground">
            No worries. Center your face and try again.
          </p>
          <button
            type="button"
            onClick={retry}
            className="mt-3 rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
          >
            Try again
          </button>
        </div>
      )}

      <p className="mt-auto pt-4 text-center text-[0.7rem] leading-relaxed text-muted-foreground/80">
        Your camera is used only for this verification step. It's not part of
        your public profile.
      </p>
    </div>
  );
}
