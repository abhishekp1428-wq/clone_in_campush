/**
 * The face detector Amazon's liveness component ships inside its own package
 * (`@tensorflow-models/face-detection`, MediaPipe's short-range BlazeFace),
 * reached through the `amplify-face-detection` alias in vite.config.ts. Only
 * the parts the get-ready camera uses are declared.
 */
declare module "amplify-face-detection" {
  export interface DetectedFace {
    box: { xMin: number; yMin: number; width: number; height: number };
  }

  export interface FaceDetectorModel {
    estimateFaces(
      input: HTMLVideoElement,
      config?: { flipHorizontal?: boolean },
    ): Promise<DetectedFace[]>;
    dispose(): void;
  }

  export const SupportedModels: { readonly MediaPipeFaceDetector: "MediaPipeFaceDetector" };

  export function createDetector(
    model: "MediaPipeFaceDetector",
    config: { runtime: "tfjs"; detectorModelUrl: string; maxFaces?: number; modelType?: "short" },
  ): Promise<FaceDetectorModel>;
}
