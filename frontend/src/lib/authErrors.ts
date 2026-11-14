// Plain words for sign-in failures, shown under the email field.
import { describeError, isApiError } from "@/services/api";

export interface AuthProblem {
  title: string;
  detail: string;
}

/** The server refused a Google account: not a campus address, or not managed by the campus. */
export function isNotACampusGoogleAccount(error: unknown): boolean {
  return (
    isApiError(error) &&
    (error.code === "google_account_not_college" || error.code === "college_email_required")
  );
}

/**
 * Why "send me a code" (or Google sign-in) didn't work.
 *
 * Only the failures the server has no words of its own for are worded here.
 * A refused address is not one of them: the server knows which campuses are
 * open and names the domain to use, and writing a second version of that here
 * is how a screen ends up telling students something that stopped being true.
 */
export function signInProblem(error: unknown): AuthProblem {
  const code = isApiError(error) ? error.code : "";
  switch (code) {
    case "invalid_email":
    case "validation_failed":
      return { title: "Enter a valid email address.", detail: "Check it for typos and try again." };
    case "rate_limited":
      return {
        title: "Too many codes requested.",
        detail: "Wait a few minutes, then try again.",
      };
    case "email_unavailable":
      return {
        title: "We couldn't send the code.",
        detail: "Our email service didn't respond. Try again in a moment.",
      };
    case "account_suspended":
      return {
        title: "This account is suspended.",
        detail: "Contact support if you think this is a mistake.",
      };
    case "account_banned":
      return {
        title: "This account was closed.",
        detail: "It broke the community guidelines. Contact support if you think this is a mistake.",
      };
    case "account_identity_mismatch":
      return {
        title: "That Google account doesn't match.",
        detail: "Sign in with the email code instead.",
      };
    default: {
      // The server's own sentence, headline and explanation kept apart so the
      // screen can weight them: "Use your @mitsgwl.ac.in address." above
      // "Campus Crush is open to MITS Gwalior right now."
      if (isApiError(error) && error.kind === "http" && error.detail) {
        return { title: error.message, detail: error.detail };
      }
      return { title: "That didn't work.", detail: describeError(error) };
    }
  }
}
