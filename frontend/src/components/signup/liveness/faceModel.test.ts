import { afterEach, describe, expect, it, vi } from "vitest";

// MediaPipe itself can't run in jsdom; a stand-in landmarker does what the
// real one does with the network: it reports usage to Google on close.
const fake = vi.hoisted(() => ({ options: null as unknown, closed: 0 }));

vi.mock("@mediapipe/tasks-vision", () => ({
  FaceLandmarker: {
    createFromOptions: async (_files: unknown, options: unknown) => {
      fake.options = options;
      return {
        detectForVideo: () => ({ faceLandmarks: [], faceBlendshapes: [] }),
        close: () => {
          fake.closed += 1;
          void fetch("https://odml.pa.googleapis.com/v1/log", { method: "POST" }).catch(() => {});
        },
      };
    },
  },
}));
vi.mock("@mediapipe/tasks-vision/vision_wasm_internal.js?url", () => ({ default: "/assets/loader.js" }));
vi.mock("@mediapipe/tasks-vision/vision_wasm_internal.wasm?url", () => ({ default: "/assets/runtime.wasm" }));

const { loadFaceModel } = await import("./faceModel");

describe("loadFaceModel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("takes its model from our own API and runs on the CPU", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const model = await loadFaceModel();
    expect(fake.options).toMatchObject({
      baseOptions: { modelAssetPath: "/v1/verification/liveness/face-model", delegate: "CPU" },
      runningMode: "VIDEO",
      numFaces: 2,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    model.dispose();
  });

  it("never lets the model's usage logs reach Google, and lets every other request through", async () => {
    const network = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", network);
    const model = await loadFaceModel();

    await expect(fetch("https://odml.pa.googleapis.com/v1/log")).rejects.toThrow(/stay on this phone/);
    await fetch("/v1/me");
    model.dispose();
    expect(fake.closed).toBeGreaterThan(0);
    expect(network.mock.calls.map(([url]) => String(url))).toEqual(["/v1/me"]);
    // Let go once the model is gone: the page's own fetch is back.
    expect(window.fetch).toBe(network);
  });

  it("reads no face as no face", async () => {
    vi.stubGlobal("fetch", vi.fn());
    const model = await loadFaceModel();
    const picture = document.createElement("canvas");
    expect(model.read(picture, 1)).toEqual({
      sample: { faces: 0, yaw: 0, pitch: 0, blink: 0, smile: 0, jaw: 0, size: 0 },
      boxes: [],
    });
    model.dispose();
  });
});
