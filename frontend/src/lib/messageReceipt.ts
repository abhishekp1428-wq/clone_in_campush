import { formatTimeAgo } from "@/lib/date";
import type { ConversationSummary, Message } from "@/types";

/** One tick, two ticks, or nothing yet. */
export type Ticks = "none" | "sent" | "delivered";

/**
 * How far the viewer's own message has got.
 *
 * One tick means the server has it. Two mean the other person's device has it —
 * which is not the same as them having read it, and is deliberately not gated
 * by the read-receipts setting: "it arrived" is the sender's own business.
 */
export function ticksFor(message: Message, partnerDeliveredUpTo: number): Ticks {
  if (message.from !== "me" || message.seq === null) return "none";
  return message.seq <= partnerDeliveredUpTo ? "delivered" : "sent";
}

/**
 * Whether the server would still take a change to the viewer's own message
 * (`chat/service.py`, `edit`). On a plan with a message limit (Free) it can be
 * changed only until the other person has seen it: the read, where receipts
 * show it, otherwise the delivery (the second tick). Anywhere else, always.
 */
export function editOpen(
  message: Message,
  conversation: Pick<ConversationSummary, "partnerReadUpTo" | "partnerDeliveredUpTo">,
  free: boolean,
): boolean {
  if (!free || message.seq === null) return true;
  return message.seq > (conversation.partnerReadUpTo ?? conversation.partnerDeliveredUpTo);
}

/**
 * "Seen", "Seen 4m ago" — or null when they haven't, or when either of them
 * has read receipts off.
 */
export function seenLabel(
  message: Message,
  partnerReadUpTo: number | null,
  partnerReadAt: number | null,
  now: number,
): string | null {
  if (message.from !== "me" || message.seq === null) return null;
  if (partnerReadUpTo === null || message.seq > partnerReadUpTo) return null;
  if (partnerReadAt === null) return "Seen";
  const ago = formatTimeAgo(partnerReadAt, now);
  return ago === "Just now" ? "Seen" : `Seen ${ago} ago`;
}
