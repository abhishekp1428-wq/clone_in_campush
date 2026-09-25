/** The signed-in student as the server knows them. */
export interface SessionUser {
  id: string;
  /** Their verified email (normalised by the server). */
  email: string;
  createdAt: string;
}

/** What a successful sign-in (code or Google) returns. The session cookie is set by then. */
export interface SignInResult {
  user: SessionUser;
  /** True when this sign-in created the account. */
  isNewUser: boolean;
}

/**
 * Student sessions. The server owns them: the browser holds only an HttpOnly
 * cookie it can't read, so "who is signed in" always comes from here.
 */
export interface AuthService {
  /** The student signed in on this browser, or null. Throws ApiError when the API is unreachable. */
  currentSession(signal?: AbortSignal): Promise<SessionUser | null>;
  /** Exchanges a Google ID token (from Google Identity Services) for a session. */
  signInWithGoogle(credential: string): Promise<SignInResult>;
  /** Ends this browser's session on the server. */
  logOut(): Promise<void>;
}
