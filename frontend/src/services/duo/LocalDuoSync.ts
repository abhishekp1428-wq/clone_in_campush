import type { DuoEvent, DuoId } from "@/types";
import type { DuoSync } from "./DuoSync";

/** In-memory DuoSync: events only travel within this browser tab. */
export class LocalDuoSync implements DuoSync {
  private readonly listeners = new Map<DuoId, Set<(event: DuoEvent) => void>>();

  publish(event: DuoEvent): void {
    for (const listener of this.listeners.get(event.duoId) ?? []) listener(event);
  }

  subscribe(duoId: DuoId, listener: (event: DuoEvent) => void): () => void {
    let set = this.listeners.get(duoId);
    if (!set) {
      set = new Set();
      this.listeners.set(duoId, set);
    }
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  }
}
