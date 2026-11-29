import { useEffect, useRef, useState } from "react";
import type { FaceSample } from "@/lib/faceChallenge";
import { GuideTracker, lumaOf, ovalFor, toDisplay, type GuideState, type Size } from "@/lib/faceGuide";
import type { FaceModel } from "./faceModel";

// The model brings its runtime with it: loaded when the camera step opens,
// never with the app.
const loadFaceModel = () => import("./faceModel").then((module) => module.loadFaceModel());

/**
 * `unavailable`: the model couldn't load or keeps failing (offline, a WebView
 * without WebAssembly). The check can't run without it.
 */
export type TrackingStatus =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "guiding"; state: GuideState };

/** One frame the model read. `photo()` is that same frame as a JPEG, only while the callback runs. */
export interface TrackedFrame {
  sample: FaceSample;
  photo: () => string;
}

/** About 12 readings a second: smooth enough to feel live, light on a phone. */
const INTERVAL_MS = 80;
/** Waiting longer than this for the model means it isn't coming. */
const LOAD_TIMEOUT_MS = 20_000;
/** This many failed readings in a row and the model is given up on. */
const MAX_FAILURES = 10;
/** The frame the model reads (and the photos) is at most this wide or tall. */
const MAX_SIDE = 800;
/** Brightness is read from a thumbnail of the frame. */
const SAMPLE = { width: 64, height: 48 } as const;
/** Four photos at this stay well inside the server's size limits. */
const JPEG_QUALITY = 0.8;

/**
 * Runs the face model on the live preview. Each frame is drawn once, read for
 * the guide (where the face is, how bright) and for the moves (`onFrame`), and
 * dropped, unless the moves ask for it as a photo.
 */
export function useFaceTracking(
  video: HTMLVideoElement | null,
  display: Size | null,
  enabled: boolean,
  onFrame?: (frame: TrackedFrame, now: number) => void,
): TrackingStatus {
  const [status, setStatus] = useState<TrackingStatus>({ kind: "loading" });
  const [model, setModel] = useState<FaceModel | null>(null);
  const frameListener = useRef(onFrame);
  useEffect(() => {
    frameListener.current = onFrame;
  });

  useEffect(() => {
    let cancelled = false;
    let loaded: FaceModel | null = null;
    const timeout = window.setTimeout(() => {
      if (!cancelled) setStatus((now) => (now.kind === "loading" ? { kind: "unavailable" } : now));
    }, LOAD_TIMEOUT_MS);
    loadFaceModel().then(
      (ready) => {
        if (cancelled) {
          ready.dispose();
          return;
        }
        loaded = ready;
        setModel(ready);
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
    if (!model || !video || !enabled || width === 0 || height === 0) return;
    const screen = { width, height };
    const tracker = new GuideTracker(ovalFor(screen));
    const picture = document.createElement("canvas");
    const pictureContext = picture.getContext("2d");
    const thumb = document.createElement("canvas");
    thumb.width = SAMPLE.width;
    thumb.height = SAMPLE.height;
    const thumbContext = thumb.getContext("2d", { willReadFrequently: true });
    let stopped = false;
    let timer = 0;
    let failures = 0;

    const read = () => {
      if (video.readyState < 2 || video.videoWidth === 0 || !pictureContext) return;
      const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight));
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      if (picture.width !== w || picture.height !== h) {
        picture.width = w;
        picture.height = h;
      }
      pictureContext.drawImage(video, 0, 0, w, h);
      const now = performance.now();
      const { sample, boxes } = model.read(picture, now);

      let frameLuma = 128;
      let faceLuma: number | null = null;
      if (thumbContext) {
        thumbContext.drawImage(picture, 0, 0, SAMPLE.width, SAMPLE.height);
        const pixels = thumbContext.getImageData(0, 0, SAMPLE.width, SAMPLE.height).data;
        frameLuma = lumaOf(pixels, SAMPLE.width);
        const [only] = boxes;
        if (boxes.length === 1 && only) {
          const sx = SAMPLE.width / w;
          const sy = SAMPLE.height / h;
          faceLuma = lumaOf(pixels, SAMPLE.width, {
            x: only.x * sx,
            y: only.y * sy,
            width: only.width * sx,
            height: only.height * sy,
          });
        }
      }
      const source = { width: w, height: h };
      const faces = boxes.map((box) => toDisplay(box, source, screen));
      setStatus({ kind: "guiding", state: tracker.update({ faces, faceLuma, frameLuma }, now) });
      frameListener.current?.(
        { sample, photo: () => picture.toDataURL("image/jpeg", JPEG_QUALITY).split(",")[1] ?? "" },
        now,
      );
    };

    const tick = () => {
      const started = performance.now();
      try {
        read();
        failures = 0;
      } catch {
        failures += 1;
        if (failures >= MAX_FAILURES) {
          setStatus({ kind: "unavailable" });
          return;
        }
      }
      if (stopped) return;
      timer = window.setTimeout(tick, Math.max(0, INTERVAL_MS - (performance.now() - started)));
    };
    tick();

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      // What it last saw is stale now (the camera paused, the screen resized):
      // a "Perfect" from before must not start the moves when it comes back.
      setStatus((now) => (now.kind === "guiding" ? { kind: "loading" } : now));
    };
  }, [model, video, enabled, width, height]);

  return status;
}
