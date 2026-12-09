// The face model behind the human check: Google's MediaPipe Face Landmarker.
// The runtime ships with the app (Vite copies its two files beside the
// bundle); the model file comes from our own API, which judges the photos
// with the very same file. Nothing is fetched from anyone else.
//
// It runs only on the device. The frames it reads are dropped; only the four
// photos the check takes are sent, to our server, which deletes them once read.
import { FaceLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import type { Box } from "@/lib/faceGuide";
import { measure, noSample, type FaceSample } from "@/lib/faceChallenge";
import { apiOrigin } from "@/services/api/client";

const MODEL_PATH = "/v1/verification/liveness/face-model";
/** Two, so a second person in the picture is seen. */
const MAX_FACES = 2;

export interface FaceFrame {
  sample: FaceSample;
  /** Each face's box, in the picture's own pixels (not mirrored). */
  boxes: Box[];
}

export interface FaceModel {
  read(picture: HTMLCanvasElement, timestamp: number): FaceFrame;
  dispose(): void;
}

/**
 * MediaPipe's web runtime reports usage statistics to Google with `fetch`
 * (once a minute and on close), and has no setting to stop it. Nothing about a
 * student's check goes anywhere but our server, so while the model is loaded
 * that one address is refused here, before any request is made.
 */
export const GOOGLE_USAGE_LOGS = "https://odml.pa.googleapis.com/";
let holding = 0;
let passThrough: typeof fetch | null = null;

function holdUsageLogs(): () => void {
  if (holding++ === 0) {
    const original = window.fetch;
    passThrough = original;
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(GOOGLE_USAGE_LOGS)) {
        return Promise.reject(new TypeError("The face model's usage logs stay on this phone."));
      }
      return original(input, init);
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--holding === 0 && passThrough) {
      window.fetch = passThrough;
      passThrough = null;
    }
  };
}

export async function loadFaceModel(): Promise<FaceModel> {
  const release = holdUsageLogs();
  let landmarker: FaceLandmarker;
  try {
    landmarker = await FaceLandmarker.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        // The GPU path isn't there in every Android WebView; the CPU one is, and
        // keeps up at the dozen readings a second the check takes.
        baseOptions: { modelAssetPath: `${apiOrigin()}${MODEL_PATH}`, delegate: "CPU" },
        runningMode: "VIDEO",
        numFaces: MAX_FACES,
        outputFaceBlendshapes: true,
        // The head pose, for looking up and down.
        outputFacialTransformationMatrixes: true,
      },
    );
  } catch (error) {
    release();
    throw error;
  }
  return {
    read(picture, timestamp) {
      const result = landmarker.detectForVideo(picture, timestamp);
      const faces = result.faceLandmarks.length;
      const boxes = result.faceLandmarks.map((points) => {
        const xs = points.map((point) => point.x * picture.width);
        const ys = points.map((point) => point.y * picture.height);
        const x = Math.min(...xs);
        const y = Math.min(...ys);
        return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
      });
      const [only] = result.faceLandmarks;
      if (faces !== 1 || !only) {
        return { sample: noSample(faces), boxes };
      }
      const scores = new Map(
        (result.faceBlendshapes[0]?.categories ?? []).map((category) => [category.categoryName, category.score]),
      );
      const pose = result.facialTransformationMatrixes?.[0]?.data;
      return { sample: measure(only, scores, faces, pose), boxes };
    },
    dispose() {
      // Closing sends the last of its usage logs: still refused, then let go.
      landmarker.close();
      release();
    },
  };
}
