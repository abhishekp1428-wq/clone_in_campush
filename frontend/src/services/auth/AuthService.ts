import type { AccountSummary, UserProfile } from "@/types";

export interface AuthService {
  /** Resolves the matching account, or null when the credentials don't match one. */
  signIn(email: string, password: string): Promise<AccountSummary | null>;
  /** Attaches a finished profile to an account so a later sign-in restores it. */
  saveProfile(email: string, profile: UserProfile): void;
}
