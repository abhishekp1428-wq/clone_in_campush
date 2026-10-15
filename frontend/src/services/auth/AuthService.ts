/** A campus, as the server describes it. */
export interface CollegeSummary {
  id: string;
  slug: string;
  name: string;
  city: string;
}

/** The signed-in student as the server knows them. */
export interface SessionUser {
  id: string;
  /** Their verified email (normalised by the server). */
  email: string;
  createdAt: string;
  /**
   * The college their email or Google account proved. Every sign-in sets it;
   * null only for accounts from before college verification existed.
   */
  college: CollegeSummary | null;
  /** Passed the liveness check (decided by the server). Separate from the college. */
  humanVerified: boolean;
  /** Finished onboarding: the server has their profile. */
  profileComplete: boolean;
}

/** A signed-in student whose college the server has verified. */
export type MemberUser = SessionUser & { college: CollegeSummary };

export function isMember(user: SessionUser): user is MemberUser {
  return user.college !== null;
}

/** What a successful sign-in (code or Google) returns. The session cookie is set by then. */
export interface SignInResult {
  user: SessionUser;
  /** True when this sign-in created the account. */
  isNewUser: boolean;
}

export interface DemoLoginParams {
  email?: string;
  markVerified?: boolean;
  markOnboarded?: boolean;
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
  /** 1-click demo login for development and testing without OTP. */
  demoLogin(params?: DemoLoginParams): Promise<SignInResult>;
  /** Ends this browser's session on the server. */
  logOut(): Promise<void>;
}
