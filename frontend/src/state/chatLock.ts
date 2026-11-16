/**
 * The conversation the plan has closed, and what to say about it.
 *
 * Free gets one message. The server refuses the next with 402 and the sentence
 * to show; the composer is then replaced by the upgrade prompt rather than
 * letting someone type into a box that cannot send. Kept here, outside the app
 * context, so the chat screen can show it without the whole provider knowing
 * about plans.
 *
 * It clears when the student opens a different Duo, or when their plan
 * changes — which is what sends the kept message.
 */
import { useSyncExternalStore } from "react";
import type { DuoId } from "@/types";

interface ChatLock {
  duoId: DuoId;
  /** The server's own words, e.g. "You've used your messages for now." */
  message: string;
  detail: string | undefined;
  /**
   * What they had written when the plan refused it.
   *
   * This is the highest-intent moment in the app: they have a match, they
   * typed words, they want them delivered. Throwing the words away makes the
   * refusal a wall; keeping them makes it a toll gate, and the message goes
   * the moment the plan allows it.
   */
  draft: string;
  /** The plan at the moment of the refusal. A different one means this is stale. */
  planId: string;
}

let locked: ChatLock | null = null;
const listeners = new Set<() => void>();

export const chatLock = {
  get: (): ChatLock | null => locked,
  set(next: ChatLock | null): void {
    locked = next;
    listeners.forEach((listener) => listener());
  },
  clear(duoId: DuoId): void {
    if (locked?.duoId === duoId) chatLock.set(null);
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** The lock for `duoId`, or null when this conversation is open. */
export function useChatLock(duoId: DuoId): ChatLock | null {
  const current = useSyncExternalStore(chatLock.subscribe, chatLock.get, chatLock.get);
  return current?.duoId === duoId ? current : null;
}
