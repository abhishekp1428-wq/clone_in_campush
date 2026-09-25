import type { SignInResult } from "@/services/auth/AuthService";

/** One emailed code, as the server issued it. */
export interface OtpChallenge {
  challengeId: string;
  /** The address the code went to, normalised by the server. */
  email: string;
  /** Epoch ms (device clock) after which the code is refused. */
  expiresAt: number;
  /** Epoch ms (device clock) from which "Resend code" works. */
  resendAvailableAt: number;
}

/**
 * Passwordless sign-in: a one-time code emailed to the student proves they own
 * the address. Verifying the code signs them in (the server sets the session
 * cookie) and creates the account the first time. Failures are ApiErrors with
 * codes such as `code_invalid`, `code_expired`, `code_attempts_exhausted`,
 * `resend_too_soon`, `resend_limit_reached`, `rate_limited`, `email_unavailable`.
 */
export interface OtpService {
  start(email: string): Promise<OtpChallenge>;
  resend(challengeId: string): Promise<OtpChallenge>;
  verify(challengeId: string, code: string): Promise<SignInResult>;
}
