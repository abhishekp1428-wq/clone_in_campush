// Plain words for sign-in failures, shown under the email field.
import { describeError, isApiError } from "@/services/api";

export interface AuthProblem {
  title: string;
  detail: string;
}

/** Shown before any request when the address isn't on the campus domain. */
export const NOT_A_COLLEGE_EMAIL: AuthProblem = {
  title: "Use your college email.",
  detail: "Campus Crush is currently limited to students with a verified college email.",
};

/** Why "send me a code" (or Google sign-in) didn't work. */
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
