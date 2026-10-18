import type { Confession } from "@/types";

export type ConfessionReportReason = "names_someone" | "harassment" | "spam" | "other";

/** Which wall the viewer is looking at. The order is the server's. */
export type ConfessionSort = "latest" | "loved" | "mine";

/**
 * The campus confessions wall: shared by the whole college, kept on the server,
 * and anonymous. Nothing in a response says who wrote a confession.
 *
 * Failures are ApiErrors: `unprocessable` (the text names someone, or is too
 * short or too long), `not_found` (already gone), `forbidden` (not the
 * author's to delete), `rate_limited`.
 */
export interface ConfessionService {
  /** The wall in the order the server decides, without anything this viewer reported. */
  list(sort?: ConfessionSort, signal?: AbortSignal): Promise<Confession[]>;
  /** Posts anonymously. The server checks the text and rejects anything identifying. */
  post(text: string): Promise<Confession>;
  /** Loves it, or takes the love back. */
  toggleLove(id: string): Promise<void>;
  /** Deletes one of the viewer's own confessions. */
  remove(id: string): Promise<void>;
  /** Reports it to moderation; it leaves this viewer's wall at once. */
  report(id: string, reason: ConfessionReportReason): Promise<void>;
}
