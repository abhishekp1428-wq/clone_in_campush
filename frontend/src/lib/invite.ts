import { describeError, isApiError } from "@/services/api";
import type { InviteSummary } from "@/services/engagement/EngagementService";

/** The message a student sends a friend: where to get the app, and the code to enter. */
export function inviteMessage(invite: Pick<InviteSummary, "code" | "joinBonus">): string {
  return (
    `Join me on Campus Crush, the app for our campus: https://campuscrush.cc\n` +
    `When you sign up, enter my code ${invite.code} and we both get ${invite.joinBonus} free swaps.`
  );
}

/** A WhatsApp link that opens a chat picker with the message already written. */
export function whatsAppLink(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * What a refused code is told. The server words every reason it gives — the
 * window has closed, sign-up isn't finished, the bonus is on hold — and
 * `describeError` passes those words through. Only the guess-rate cut-off is
 * worded here, because "too many requests" doesn't say what to do next.
 */
export function redeemProblem(error: unknown): string {
  if (isApiError(error) && error.status === 429) {
    return "That's a lot of tries. Wait an hour and check the code with your friend.";
  }
  return describeError(error);
}
