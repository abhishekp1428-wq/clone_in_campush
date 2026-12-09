import type { Move } from "@/lib/faceChallenge";

/**
 * `face_challenge`: the server's own check (every deployed environment).
 * `local_dev`: the server's local-development stand-in (local machines only).
 */
export type LivenessProviderKind = "face_challenge" | "local_dev";

/** One check, started by the server for the signed-in student. */
export interface LivenessSession {
  id: string;
  provider: LivenessProviderKind;
  /** How many moves follow the photo looking straight at the camera. The server reveals each in turn. */
  moves: number;
  /** Epoch ms (device clock) by which the check must be done. */
  expiresAt: number;
}

/** The server's decision. The phone never decides whether someone passed. */
export type LivenessOutcome =
  | { status: "succeeded" }
  | { status: "failed"; reason: string | null }
  | { status: "expired"; reason: string | null };

/** The server's answer to one photo: the next move to show, or its decision. */
export type LivenessStep = { status: "next"; move: Move; step: number } | LivenessOutcome;

/**
 * Human verification during sign-up. Failures are ApiErrors, e.g.
 * `already_human_verified`, `rate_limited`, `college_verification_required`.
 */
export interface LivenessService {
  startSession(): Promise<LivenessSession>;
  /**
   * Sends one photo (a base64 JPEG): step 0 looks straight at the camera, then
   * one per move as revealed. Sending a step again after a lost answer is safe:
   * the server says again what comes next.
   */
  step(sessionId: string, step: number, photo: string, signal?: AbortSignal): Promise<LivenessStep>;
}
