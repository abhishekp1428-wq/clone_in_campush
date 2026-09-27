// Plain words for sign-in failures, shown under the email field.
import { describeError, isApiError } from "@/services/api";

export interface AuthProblem {
  title: string;
  detail: string;
}

/** The server refused a Google account: not a college address, or not managed by the college. */
export function isNotACollegeGoogleAccount(error: unknown): boolean {
  return (
    isApiError(error) &&
    (error.code === "google_account_not_college" || error.code === "college_email_required")
  );
}

/**
 * Why "send me a code" (or Google sign-in) didn't work. `screen` picks the
 * wording for a non-college address: joining explains the rule, logging in
 * reminds them which address they joined with.
 */
export function signInProblem(error: unknown, screen: "join" | "login" = "join"): AuthProblem {
  const code = isApiError(error) ? error.code : "";
  switch (code) {
    case "college_email_required":
      return {
        title: "Use your college email.",
        detail:
          screen === "login"
            ? "It's the one you joined Campus Crush with."
            : "Campus Crush is currently limited to students with a verified college email.",
      };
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
    case "account_deleted":
      return { title: "This account was deleted.", detail: "It can't be used to sign in." };
    case "account_identity_mismatch":
      return {
        title: "That Google account doesn't match.",
        detail: "Sign in with the email code instead.",
      };
    default:
      return { title: "That didn't work.", detail: describeError(error) };
  }
}
