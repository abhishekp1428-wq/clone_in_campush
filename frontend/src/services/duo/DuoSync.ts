import type { DuoEvent, DuoId } from "@/types";

/**
 * The real-time channel between the two people in a Duo. Everything that
 * happens in a Duo is published as a DuoEvent (`duo:message_sent`,
 * `duo:media_play`, `duo:reaction_added`…), from the viewer's actions and from
 * the partner's side. Screens subscribe to show live moments (a reaction
 * floating up, "Aarushi pressed play").
 *
 * The prototype's implementation is an in-memory bus fed by the simulated
 * partner. A production build would put a socket behind this same interface.
 */
export interface DuoSync {
  publish(event: DuoEvent): void;
  subscribe(duoId: DuoId, listener: (event: DuoEvent) => void): () => void;
}
