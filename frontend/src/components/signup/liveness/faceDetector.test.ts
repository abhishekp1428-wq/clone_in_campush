import { describe, expect, it } from "vitest";

describe("amplify-face-detection", () => {
  // The alias points into @aws-amplify/ui-react-liveness's own files (its
  // package `exports` doesn't offer the detector). An upgrade that moves the
  // file fails here, with this name in the message, rather than in a deploy.
  it("still resolves to the detector Amazon's component ships", async () => {
    const detection = await import("amplify-face-detection");
    expect(typeof detection.createDetector).toBe("function");
    expect(detection.SupportedModels.MediaPipeFaceDetector).toBe("MediaPipeFaceDetector");
  }, 20_000);
});
