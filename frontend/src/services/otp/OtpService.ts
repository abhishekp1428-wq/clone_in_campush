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
  /**
   * The code was given to this person directly rather than emailed, which the
   * server does for one provisioned account: a payment gateway's reviewer, who
   * has no college inbox to receive anything at. The screen has to say so, or
   * they wait for mail that will never arrive and decide the app is broken.
   */
  codeSupplied: boolean;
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
  /**
   * `phone` is the optional number offered on the join screen, kept only when
   * this creates the account. It is contact information and never a way in:
   * there is no signing in by phone.
   */
  verify(challengeId: string, code: string, phone?: string): Promise<SignInResult>;
}
