import { describeError, isApiError } from "@/services/api";

/** What to say when the console refuses a sign-in. */
export function refusal(error: unknown): string {
  // The server does not say which of the two was wrong, and neither does this:
  // it would tell a guesser which addresses are operators.
  if (isApiError(error) && error.status === 401) {
    return "That address and code don't match. Codes change every 30 seconds, so use the one showing now.";
  }
  if (isApiError(error) && error.status === 429) {
    const minutes = Math.max(1, Math.ceil((error.retryAfter ?? 15 * 60) / 60));
    return `Too many wrong codes. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`;
  }
  return describeError(error);
}
