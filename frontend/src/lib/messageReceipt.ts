import { formatTimeAgo } from "@/lib/date";
import type { Message } from "@/types";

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
