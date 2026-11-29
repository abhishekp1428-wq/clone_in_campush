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
  /** The moves to ask for, in this order. */
  challenges: Move[];
  /** Epoch ms (device clock) by which the photos must reach the server. */
  expiresAt: number;
}

/** The server's decision. The phone never decides whether someone passed. */
export type LivenessOutcome =
  | { status: "succeeded" }
  | { status: "failed"; reason: string | null }
  | { status: "expired"; reason: string | null };

/**
 * Human verification during sign-up. Failures are ApiErrors, e.g.
 * `already_human_verified`, `rate_limited`, `college_verification_required`.
 */
export interface LivenessService {
  startSession(): Promise<LivenessSession>;
  /** Sends the check's photos (base64 JPEGs, the straight one first); the server judges them. */
  decide(sessionId: string, photos: string[], signal?: AbortSignal): Promise<LivenessOutcome>;
}
