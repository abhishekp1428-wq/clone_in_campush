// The face detector behind the get-ready camera: MediaPipe's short-range
// BlazeFace, the same detector and the same model file Amazon's liveness
// component uses, loaded from the same Amazon addresses. A phone downloads the
// model and the WebAssembly runtime once and both steps use them.
//
// It runs only on the device. Nothing it sees is stored or sent anywhere.
import { createDetector, SupportedModels, type FaceDetectorModel } from "amplify-face-detection";
import { env, ready, setBackend } from "@tensorflow/tfjs-core";
import { setWasmPaths, version_wasm } from "@tensorflow/tfjs-backend-wasm";
import type { Box } from "@/lib/faceGuide";

const CDN = "https://cdn.liveness.rekognition.amazonaws.com/face-detection";
/** Pinned by Amazon's component (BLAZEFACE_VERSION in its blazefaceFaceDetection). */
const MODEL_URL = `${CDN}/tensorflow-models/blazeface/1.0.2/model/model.json`;
const WASM_URL = `${CDN}/tensorflow/tfjs-backend-wasm/${version_wasm}/`;

/** Enough to tell one person from several; more only costs time. */
const MAX_FACES = 3;

export interface FaceDetector {
  /** Faces in the video's own pixels, not mirrored. */
  detect(video: HTMLVideoElement): Promise<Box[]>;
  dispose(): void;
}

const wasmSupported = () =>
  typeof WebAssembly === "object" && typeof WebAssembly.validate === "function";

/** The binary TF.js will fetch on this device, chosen the way TF.js chooses it. */
async function wasmBinary(): Promise<string> {
  const simd = await env().getAsync("WASM_HAS_SIMD_SUPPORT");
  const threads = await env().getAsync("WASM_HAS_MULTITHREAD_SUPPORT");
  if (simd && threads) return `${WASM_URL}tfjs-backend-wasm-threaded-simd.wasm`;
  if (simd) return `${WASM_URL}tfjs-backend-wasm-simd.wasm`;
  return `${WASM_URL}tfjs-backend-wasm.wasm`;
}

/**
 * TF.js keeps one WebAssembly runtime for the page, shared with Amazon's
 * component, and a start that fails can't be undone: after a failed download,
 * TF.js refuses new paths, so Amazon's own start would fail too until the page
 * reloads. So the file is downloaded first, the way TF.js will ask for it, and
 * TF.js is started only once the browser has it. If it can't be had, the
 * guide stands aside and Amazon's check gets its own clean try.
 *
 * There's no fallback to TF.js's CPU backend: it runs the model on the main
 * thread slowly enough to stutter the camera screen, which is worse than no
 * guide. Once started, Amazon's setup sets the same paths and backend again,
 * which TF.js allows.
 */
async function startBackend(): Promise<void> {
  if (!wasmSupported()) throw new Error("This browser has no WebAssembly.");
  const response = await fetch(await wasmBinary(), { credentials: "same-origin" });
  if (!response.ok) throw new Error(`The face guide's runtime didn't download (${response.status}).`);
  await response.arrayBuffer();
  setWasmPaths(WASM_URL);
  if (!(await setBackend("wasm"))) throw new Error("The face guide's runtime didn't start.");
}

export async function loadFaceDetector(): Promise<FaceDetector> {
  await startBackend();
  await ready();
  const model: FaceDetectorModel = await createDetector(SupportedModels.MediaPipeFaceDetector, {
    runtime: "tfjs",
    detectorModelUrl: MODEL_URL,
    modelType: "short",
    maxFaces: MAX_FACES,
  });
  return {
    async detect(video) {
      // The detector measures a <video> by its width and height attributes,
      // not by the camera's pixels, and both are 0 unless set; every box then
      // comes back scaled wrong. (Amazon's component sets them on its own.)
      // CSS still decides how big the preview looks on screen.
      if (video.width !== video.videoWidth) video.width = video.videoWidth;
      if (video.height !== video.videoHeight) video.height = video.videoHeight;
      const faces = await model.estimateFaces(video, { flipHorizontal: false });
      return faces.map(({ box }) => ({
        x: box.xMin,
        y: box.yMin,
        width: box.width,
        height: box.height,
      }));
    },
    dispose: () => model.dispose(),
  };
}
