// Step 2 when the API runs its local-development liveness stand-in
// (LIVENESS_PROVIDER=local_dev, which the API refuses outside local and test).
// It uses the real camera, so permission and device problems behave as in
// production, but it is not a security check, and says so.
import { useEffect, useState } from "react";
import { CameraDenied } from "../CameraDenied";
import { CameraTrouble } from "./CameraTrouble";
import { useCamera } from "./useCamera";

interface LocalDevCheckProps {
  onFinished: () => void;
}

export function LocalDevCheck({ onFinished }: LocalDevCheckProps) {
  const camera = useCamera();
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (video) video.srcObject = camera.stream;
  }, [video, camera.stream]);

  if (camera.status === "denied") return <CameraDenied onRetry={camera.retry} />;
  if (camera.status === "busy" || camera.status === "missing") {
    return <CameraTrouble status={camera.status} onRetry={camera.retry} />;
  }

  const live = camera.status === "live";
  return (
    <div className="absolute inset-0 overflow-hidden bg-ink">
      <video
        ref={setVideo}
        autoPlay
        muted
        playsInline
        aria-label="Your camera preview"
        className="h-full w-full -scale-x-100 object-cover"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[44%] flex -translate-y-1/2 justify-center">
        <div className="aspect-[1/1.32] w-[62%] rounded-[50%] border-[3px] border-paper/90" />
      </div>
      {!live && (
        <p className="absolute inset-0 flex items-center justify-center px-8 text-center font-title text-xl text-paper">
          Starting your camera…
        </p>
      )}
      <div className="absolute inset-x-0 bottom-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="-rotate-[0.6deg] rounded-[1.1rem] bg-paper px-5 pb-5 pt-4 text-ink card-shadow">
          <p className="font-title text-xl leading-tight">Local development check</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The real liveness check runs in staging and production.
          </p>
          <button
            type="button"
            disabled={!live}
            onClick={() => {
              camera.release();
              onFinished();
            }}
            className="mt-4 min-h-12 w-full rounded-full bg-primary text-sm font-semibold text-ink transition-[filter] hover:brightness-105 disabled:opacity-60 tap"
          >
            Finish check
          </button>
        </div>
      </div>
    </div>
  );
}
