import type { DuoId, Message, MessageReactionEmoji } from "@/types";

/** A page of a Duo's conversation, oldest first. */
export interface MessagesPage {
  messages: Message[];
  /** There are earlier messages (ask with `before`). */
  hasOlder: boolean;
  /** How far the other person has read; null unless both have read receipts on. */
  partnerReadUpTo: number | null;
}

/**
 * The conversation inside a Duo, on the server. Messages are relative to the
 * viewer ("me" / "them"). Failures are ApiErrors: `duo_not_found`, `duo_ended`
 * (410), `message_empty`, `message_too_long`, `message_invalid`,
 * `message_not_found`, `rate_limited`, or network errors (retryable).
 */
export interface ChatService {
  /** The newest messages, or those before/after a seq. */
  page(duoId: DuoId, options?: { before?: number; after?: number; limit?: number }): Promise<MessagesPage>;
  /**
   * Sends a message named by the app (`clientId`). Sending again with the same id
   * returns the same message, so a retry never makes a second one.
   */
  send(duoId: DuoId, clientId: string, text: string): Promise<Message>;
  /** Sets (or, with null, takes back) the viewer's reaction. Returns the message. */
  react(duoId: DuoId, messageId: string, emoji: MessageReactionEmoji | null): Promise<Message>;
  /** The viewer has read up to this seq. Returns where their read point is. */
  markRead(duoId: DuoId, upToSeq: number): Promise<number>;
}
