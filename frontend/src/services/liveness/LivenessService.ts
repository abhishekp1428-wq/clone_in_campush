/** Guidance stages of the liveness check, in the order the UI shows them. */
export type LivenessStep =
  | "center"
  | "look"
  | "blink1"
  | "blink2"
  | "more"
  | "checking";

export interface LivenessHandlers {
  onStep(step: LivenessStep): void;
  onPass(): void;
  onFail(): void;
}

export interface LivenessChallenge {
  /** Stops the challenge silently (e.g. the screen unmounted). */
  cancel(): void;
  /** Ends the challenge as failed (e.g. the camera track ended). */
  fail(): void;
}

/** Confirms a real person is in front of the camera during sign-up. */
export interface LivenessService {
  runChallenge(stream: MediaStream, handlers: LivenessHandlers): LivenessChallenge;
}
