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
  /** Their college ID or library card was checked and approved (by the server). */
  idVerified: boolean;
  /** Finished onboarding: the server has their profile. */
  profileComplete: boolean;
}

/**
 * Both checks done: a real person (the live check) who is this student (the
 * card). The app past sign-up needs both; the server refuses everything else.
 */
export function fullyVerified(user: SessionUser): boolean {
  return user.humanVerified && user.idVerified;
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
  /** Deletes the account and everything in it; `confirm` is the word the student typed. */
  deleteAccount(confirm: string): Promise<void>;
}
