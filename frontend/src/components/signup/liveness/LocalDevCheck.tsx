// The camera step when the API runs its local-development liveness stand-in
// (LIVENESS_PROVIDER=local_dev, which the API refuses outside local and test).
// It uses the real camera, so permission and device problems behave as in
// production, but it is not a security check, and says so.
import { motion, useReducedMotion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { CameraDenied } from "../CameraDenied";

interface LocalDevCheckProps {
  onFinished: () => void;
}

export function LocalDevCheck({ onFinished }: LocalDevCheckProps) {
  const reduce = useReducedMotion();
  const [camera, setCamera] = useState<"requesting" | "live" | "denied">("requesting");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mounted = useRef(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const request = useCallback(async () => {
    setCamera("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (!mounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      setCamera("live");
    } catch {
      if (mounted.current) setCamera("denied");
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void request();
    return () => {
      mounted.current = false;
      stop();
    };
  }, [request, stop]);

  useEffect(() => {
    if (camera === "live" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [camera]);

  return (
    <>
      <div className="relative mt-6 aspect-[3/4] w-full max-w-sm overflow-hidden rounded-[1.7rem] bg-foreground ring-1 ring-black/5 soft-shadow">
        {camera === "live" && (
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
                animate={reduce ? {} : { scale: [1, 1.05, 1], opacity: [0.85, 1, 0.85] }}
                transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                className="h-40 w-40 rounded-full border-2 border-white/60"
              />
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 p-5 text-center">
              <p className="text-base font-semibold text-white">Local development check</p>
              <p className="mt-1 text-[0.77rem] leading-relaxed text-white/70">
                The real liveness check runs in staging and production.
              </p>
            </div>
          </>
        )}
        {camera === "requesting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
            <Loader2 className="h-6 w-6 animate-spin" />
            <p className="text-sm font-medium">Starting your camera…</p>
          </div>
        )}
        {camera === "denied" && <CameraDenied onRetry={() => void request()} />}
      </div>
      {camera === "live" && (
        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              stop();
              onFinished();
            }}
            className="rounded-full bg-foreground px-6 py-2.5 text-sm font-semibold text-background transition hover:brightness-110 tap"
          >
            Finish check
          </button>
        </div>
      )}
    </>
  );
}
