import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// TF.js is one runtime for the whole page, shared with Amazon's component. A
// WebAssembly start that fails can't be undone (TF.js then refuses new paths),
// so ours must never be the one that fails: these replace TF.js and the
// detector to watch what loadFaceDetector asks of them.
const tf = vi.hoisted(() => ({
  setBackend: vi.fn(async () => true),
  setWasmPaths: vi.fn(),
  createDetector: vi.fn(async () => ({
    estimateFaces: async (_input: HTMLVideoElement): Promise<never[]> => [],
    dispose: () => {},
  })),
}));

vi.mock("@tensorflow/tfjs-core", () => ({
  env: () => ({ getAsync: async (flag: string) => flag === "WASM_HAS_SIMD_SUPPORT" }),
  ready: async () => {},
  setBackend: tf.setBackend,
}));
vi.mock("@tensorflow/tfjs-backend-wasm", () => ({ setWasmPaths: tf.setWasmPaths, version_wasm: "4.11.0" }));
vi.mock("amplify-face-detection", () => ({
  createDetector: tf.createDetector,
  SupportedModels: { MediaPipeFaceDetector: "MediaPipeFaceDetector" },
}));

const WASM = "https://cdn.liveness.rekognition.amazonaws.com/face-detection/tensorflow/tfjs-backend-wasm/4.11.0/";

describe("loadFaceDetector", () => {
  beforeEach(() => {
    tf.setBackend.mockClear();
    tf.setWasmPaths.mockClear();
    tf.createDetector.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("downloads the runtime file TF.js will want before starting TF.js on it", async () => {
    const fetchMock = vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { loadFaceDetector } = await import("./faceDetector");

    await loadFaceDetector();
    expect(fetchMock).toHaveBeenCalledWith(`${WASM}tfjs-backend-wasm-simd.wasm`, { credentials: "same-origin" });
    expect(tf.setWasmPaths).toHaveBeenCalledWith(WASM);
    expect(tf.setBackend).toHaveBeenCalledWith("wasm");
    expect(tf.createDetector).toHaveBeenCalled();
  });

  it.each([
    ["the download fails", async () => Promise.reject(new TypeError("Failed to fetch"))],
    ["the file isn't there", async () => new Response("", { status: 404 })],
  ])("leaves TF.js alone when %s", async (_case, answer) => {
    vi.stubGlobal("fetch", vi.fn(answer));
    const { loadFaceDetector } = await import("./faceDetector");

    await expect(loadFaceDetector()).rejects.toThrow();
    expect(tf.setWasmPaths).not.toHaveBeenCalled();
    expect(tf.setBackend).not.toHaveBeenCalled();
  });

  it("sizes the video to the camera's own pixels before reading it", async () => {
    // The detector measures a <video> by its width and height attributes, which
    // are 0 unless set: every box then came back scaled to nothing, and the
    // guide said "Center your face" to a face that was dead centre.
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 })));
    const seen: { width: number; height: number }[] = [];
    tf.createDetector.mockResolvedValueOnce({
      estimateFaces: async (input: HTMLVideoElement) => {
        seen.push({ width: input.width, height: input.height });
        return [];
      },
      dispose: () => {},
    });
    const { loadFaceDetector } = await import("./faceDetector");
    const detector = await loadFaceDetector();
    const video = document.createElement("video");
    Object.defineProperty(video, "videoWidth", { value: 480 });
    Object.defineProperty(video, "videoHeight", { value: 640 });

    await detector.detect(video);
    expect(seen).toEqual([{ width: 480, height: 640 }]);
  });

  it("gives up rather than running on the slow CPU backend", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new ArrayBuffer(8), { status: 200 })));
    tf.setBackend.mockResolvedValueOnce(false);
    const { loadFaceDetector } = await import("./faceDetector");

    await expect(loadFaceDetector()).rejects.toThrow();
    expect(tf.setBackend).toHaveBeenCalledTimes(1);
    expect(tf.setBackend).not.toHaveBeenCalledWith("cpu");
  });
});
