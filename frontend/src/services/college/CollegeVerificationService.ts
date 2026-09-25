/**
 * Client-side hint for the sign-up form: does this look like an address on the
 * supported campus domain? The server makes the real decision.
 */
export interface CollegeVerificationService {
  isCollegeEmail(email: string): boolean;
}
