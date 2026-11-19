import { useEffect, useState } from "react";
import { GuideTracker, lumaOf, ovalFor, toDisplay, type GuideState, type Size } from "@/lib/faceGuide";
import type { FaceDetector } from "./faceDetector";

// The detector brings TF.js with it: loaded when the camera step opens, never
// with the app. (A static import put it in the chunk every screen downloads.)
const loadFaceDetector = () => import("./faceDetector").then((module) => module.loadFaceDetector());

/**
 * `unavailable`: the detector couldn't load or keeps failing (offline, Amazon's
 * CDN blocked, a WebView without WebAssembly). The student can still start the
 * check; the guide was only ever a help.
 */
export type GuideStatus =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "guiding"; state: GuideState };

/** About 12 readings a second: smooth enough to feel live, light on a phone. */
const INTERVAL_MS = 80;
/** Waiting longer than this for the model means "Start anyway" shows. */
const LOAD_TIMEOUT_MS = 8000;
/** This many failed readings in a row and the guide gives up. */
const MAX_FAILURES = 10;
/** Brightness is read from a thumbnail of the frame. */
const SAMPLE = { width: 64, height: 48 } as const;

/**
 * Runs the face detector on the live preview and turns what it sees into
 * guidance. Everything stays on the device: frames are read, measured and
 * dropped.
 */
export function useFaceGuide(
  video: HTMLVideoElement | null,
  display: Size | null,
  enabled: boolean,
): GuideStatus {
  const [status, setStatus] = useState<GuideStatus>({ kind: "loading" });
  const [detector, setDetector] = useState<FaceDetector | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loaded: FaceDetector | null = null;
    const timeout = window.setTimeout(() => {
      if (!cancelled) setStatus((now) => (now.kind === "loading" ? { kind: "unavailable" } : now));
    }, LOAD_TIMEOUT_MS);
    loadFaceDetector().then(
      (ready) => {
        if (cancelled) {
          ready.dispose();
          return;
        }
        loaded = ready;
        setDetector(ready);
      },
      () => {
        if (!cancelled) setStatus({ kind: "unavailable" });
      },
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      loaded?.dispose();
    };
  }, []);

  const width = display?.width ?? 0;
  const height = display?.height ?? 0;

  useEffect(() => {
    if (!detector || !video || !enabled || width === 0 || height === 0) return;
    const screen = { width, height };
    const tracker = new GuideTracker(ovalFor(screen));
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE.width;
    canvas.height = SAMPLE.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    let stopped = false;
    let timer = 0;
    let failures = 0;

    const read = async () => {
      if (video.readyState < 2 || video.videoWidth === 0) return;
      const boxes = await detector.detect(video);
      if (stopped) return;
      const source = { width: video.videoWidth, height: video.videoHeight };
      let frameLuma = 128;
      let faceLuma: number | null = null;
      if (context) {
        context.drawImage(video, 0, 0, SAMPLE.width, SAMPLE.height);
        const pixels = context.getImageData(0, 0, SAMPLE.width, SAMPLE.height).data;
        frameLuma = lumaOf(pixels, SAMPLE.width);
        const [only] = boxes;
        if (boxes.length === 1 && only) {
          const sx = SAMPLE.width / source.width;
          const sy = SAMPLE.height / source.height;
          faceLuma = lumaOf(pixels, SAMPLE.width, {
            x: only.x * sx,
            y: only.y * sy,
            width: only.width * sx,
            height: only.height * sy,
          });
        }
      }
      const faces = boxes.map((box) => toDisplay(box, source, screen));
      const state = tracker.update({ faces, faceLuma, frameLuma }, performance.now());
      setStatus({ kind: "guiding", state });
    };

    const tick = async () => {
      const started = performance.now();
      try {
        await read();
        failures = 0;
      } catch {
        failures += 1;
        if (failures >= MAX_FAILURES) {
          setStatus({ kind: "unavailable" });
          return;
        }
      }
      if (stopped) return;
      timer = window.setTimeout(() => void tick(), Math.max(0, INTERVAL_MS - (performance.now() - started)));
    };
    void tick();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      // What it last saw is stale now (the camera paused, the screen resized):
      // a "Perfect" from before must not start a countdown when it comes back.
      setStatus((now) => (now.kind === "guiding" ? { kind: "loading" } : now));
    };
  }, [detector, video, enabled, width, height]);

  return status;
}
