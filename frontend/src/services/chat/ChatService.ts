import type { DuoId, Message, MessageReactionEmoji } from "@/types";

/** A page of a Duo's conversation, oldest first. */
export interface MessagesPage {
  messages: Message[];
  /** There are earlier messages (ask with `before`). */
  hasOlder: boolean;
  /** How far the other person has read; null unless both have read receipts on. */
  partnerReadUpTo: number | null;
  /** How far their device has the conversation: the second tick. Not gated by receipts. */
  partnerDeliveredUpTo: number;
  /** Epoch ms of their last read, for "Seen 1m ago"; null unless receipts are on. */
  partnerReadAt: number | null;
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
  /** New words for a message the viewer sent. */
  edit(duoId: DuoId, messageId: string, text: string): Promise<Message>;
  /** Takes a message back for both; it stays as a tombstone with no words. */
  deleteForEveryone(duoId: DuoId, messageId: string): Promise<Message>;
  /** Hides a message for the viewer only; the other person keeps it. */
  hideForMe(duoId: DuoId, messageId: string): Promise<void>;
  /**
   * This device has the conversation up to `upToSeq` — the second tick for the
   * other person. Unlike reading, it isn't gated by the receipts setting.
   */
  markDelivered(duoId: DuoId, upToSeq: number): Promise<number>;
}

/** One ask, as the person it is addressed to sees it. */
export interface ChatRequest {
  id: string;
  from: { publicId: string; name: string; photoUrl: string | null };
  text: string;
  createdAt: number;
}

/**
 * Asking to talk to somebody a Campus game was played with.
 *
 * There is no "my sent requests": a declined ask is silent, and a screen that
 * showed one waiting would make being turned down legible.
 */
export interface ChatRequestService {
  /** Writes the ask. It spends a message, and is delivered only if accepted. */
  ask(gameId: string, text: string): Promise<void>;
  /** Asks waiting for this student's answer. */
  waiting(signal?: AbortSignal): Promise<ChatRequest[]>;
  /** Yes opens the Duo (and returns it); no says nothing to anybody. */
  answer(requestId: string, accept: boolean): Promise<string | null>;
}
