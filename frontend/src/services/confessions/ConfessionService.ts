import type { Confession } from "@/types";

export type ConfessionReportReason = "names_someone" | "harassment" | "spam" | "other";

/**
 * The campus confessions wall. A real build keeps it on a server shared by the
 * whole campus, with moderation behind `report`; the UI only knows this.
 */
export interface ConfessionService {
  /** The wall, newest first, without anything this viewer reported. */
  list(): Promise<Confession[]>;
  /** Posts as `username` — never as a name. Callers check the text first. */
  post(text: string, username: string): Promise<Confession>;
  /** Loves it, or takes the love back. */
  toggleLove(id: string): Promise<void>;
  /** Deletes one of the viewer's own confessions. */
  remove(id: string): Promise<void>;
  /** Reports it; it's gone from this viewer's wall at once. */
  report(id: string, reason: ConfessionReportReason): Promise<void>;
}
