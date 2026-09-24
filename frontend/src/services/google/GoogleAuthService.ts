export type GoogleConnectResult = { ok: true } | { ok: false };

/**
 * One run of the "Continue with Google" flow on the sign-up screen.
 * Callers abort `signal` when the student leaves the step; results of aborted
 * calls are meaningless and must be ignored.
 */
export interface GoogleSignInSession {
  /** Prepares Google sign-in before the account chooser is shown. */
  connect(signal?: AbortSignal): Promise<GoogleConnectResult>;
  /** Connects an account entered via "Use another account". */
  connectAccount(email: string, signal?: AbortSignal): Promise<GoogleConnectResult>;
}

export interface GoogleAuthService {
  startSignIn(): GoogleSignInSession;
}
