/**
 * The conversation the plan has closed, and what to say about it.
 *
 * Free gets one message. The server refuses the next with 402 and the sentence
 * to show; the composer is then replaced by the upgrade prompt rather than
 * letting someone type into a box that cannot send. Kept here, outside the app
 * context, so the chat screen can show it without the whole provider knowing
 * about plans.
 *
 * It clears when the student opens a different Duo, or buys a plan.
 */
import { useSyncExternalStore } from "react";
import type { DuoId } from "@/types";

interface ChatLock {
  duoId: DuoId;
  /** The server's own words, e.g. "You've used your messages for now." */
  message: string;
  detail: string | undefined;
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
