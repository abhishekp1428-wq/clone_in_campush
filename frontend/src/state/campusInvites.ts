/**
 * The one game invitation the student is waiting on, shared between the
 * Campus feed (which sends it) and the banner in the app shell (which shows
 * it and follows the answer), so leaving the feed doesn't lose it.
 */
import { useSyncExternalStore } from "react";
import type { GameInvite } from "@/services";

let waiting: GameInvite | null = null;
const listeners = new Set<() => void>();

export const outgoingInvite = {
  get: (): GameInvite | null => waiting,
  set(invite: GameInvite | null): void {
    waiting = invite;
    listeners.forEach((listener) => listener());
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useOutgoingInvite(): GameInvite | null {
  return useSyncExternalStore(outgoingInvite.subscribe, outgoingInvite.get, outgoingInvite.get);
}
