import type { RealtimeClient, ServerEvent } from "@/services/realtime/RealtimeClient";
import type { DuoEvent, DuoId, DuoRoomId } from "@/types";
import type { DuoSync } from "./DuoSync";

/**
 * DuoSync over the realtime connection. Events the app publishes about the
 * viewer's own actions reach this tab's screens at once; what the other person
 * does arrives from the server and is published here as the same DuoEvents
 * (`who: "them"`), so screens listening for them don't change.
 *
 * Phase 12 carries presence: the partner coming into or leaving a room becomes
 * `duo:joined` / `duo:left`. Later phases add messages, activities and media.
 */
export class SocketDuoSync implements DuoSync {
  private readonly listeners = new Map<DuoId, Set<(event: DuoEvent) => void>>();
  /** The room the partner was last known to be in, per Duo. */
  private readonly partnerRooms = new Map<DuoId, DuoRoomId | null>();

  constructor(realtime: RealtimeClient) {
    realtime.on((event) => this.fromServer(event));
  }

  publish(event: DuoEvent): void {
    for (const listener of [...(this.listeners.get(event.duoId) ?? [])]) listener(event);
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

  private fromServer(event: ServerEvent): void {
    if (event.type === "duo:ended") {
      this.partnerRooms.delete(event.duoId);
      return;
    }
    if (event.type !== "presence:update") return;
    const at = Date.parse(event.at);
    const before = this.partnerRooms.get(event.duoId) ?? null;
    const now = event.state === "in_activity" ? event.room : null;
    this.partnerRooms.set(event.duoId, now);
    if (before === now) return;
    if (before) this.publish({ type: "duo:left", duoId: event.duoId, who: "them", room: before, at });
    if (now) this.publish({ type: "duo:joined", duoId: event.duoId, who: "them", room: now, at });
  }
}
