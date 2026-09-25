/** Short-lived AWS credentials that can only start a Face Liveness stream. */
export interface LivenessCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration: Date;
}

/**
 * `aws_rekognition`: Amazon Rekognition Face Liveness (every deployed environment).
 * `local_dev`: the server's local-development stand-in (local machines only).
 */
export type LivenessProviderKind = "aws_rekognition" | "local_dev";

/** One liveness check, started by the server for the signed-in student. */
export interface LivenessSession {
  id: string;
  provider: LivenessProviderKind;
  /** The session id the provider's camera component needs. */
  providerSessionId: string;
  region: string | null;
  credentials: LivenessCredentials | null;
  /** Epoch ms (device clock) by which the camera check must start. */
  expiresAt: number;
}

/** The server's decision. The browser never decides whether someone passed. */
export type LivenessOutcome =
  | { status: "succeeded" }
  | { status: "failed"; reason: string | null }
  | { status: "expired"; reason: string | null };

/**
 * Human verification during sign-up. Failures are ApiErrors, e.g.
 * `already_human_verified`, `rate_limited`, `liveness_unavailable`,
 * `college_verification_required`.
 */
export interface LivenessService {
  startSession(): Promise<LivenessSession>;
  /** Asks the server for its decision, waiting while the provider is still processing. */
  decide(sessionId: string, signal?: AbortSignal): Promise<LivenessOutcome>;
}
