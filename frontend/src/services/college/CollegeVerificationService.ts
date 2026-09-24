/** Decides whether an email or Google account belongs to the supported college. */
export interface CollegeVerificationService {
  isCollegeEmail(email: string): boolean;
  verifyGoogleAccount(email: string): Promise<{ verified: boolean }>;
}
