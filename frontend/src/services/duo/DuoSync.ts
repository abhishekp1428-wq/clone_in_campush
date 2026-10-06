import type { DuoEvent, DuoId } from "@/types";

/**
 * The real-time channel between the two people in a Duo. Everything that
 * happens in a Duo is published as a DuoEvent (`duo:message_sent`,
 * `duo:media_play`, `duo:reaction_added`…), from the viewer's actions and from
 * the partner's side. Screens subscribe to show live moments (a reaction
 * floating up, "Aarushi pressed play").
 *
 * SocketDuoSync carries the viewer's own events on this device and the other
 * person's from the server (the realtime connection).
 */
export interface DuoSync {
  publish(event: DuoEvent): void;
  subscribe(duoId: DuoId, listener: (event: DuoEvent) => void): () => void;
}
