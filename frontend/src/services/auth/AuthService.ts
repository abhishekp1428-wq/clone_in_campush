import type { AccountSummary, UserProfile } from "@/types";

/**
 * Student accounts. There are no passwords: owning the college email is the
 * credential, proven with a one-time code (see OtpService) at sign-up and at
 * every login. Callers only reach these methods once the email is verified.
 */
export interface AuthService {
  /** Opens the account for a verified email; an existing one is kept as it is. */
  openAccount(email: string, name: string): void;
  /** The account for a verified email, or null when it has none yet. */
  findAccount(email: string): Promise<AccountSummary | null>;
  /** Attaches a finished profile to an account so a later login restores it. */
  saveProfile(email: string, profile: UserProfile): void;
  /** Keeps a student's progress with their account when they log out. */
  saveProgress(email: string, progress: unknown): void;
  /** Forgets every account (the demo's full reset). */
  forgetAll(): void;
}
