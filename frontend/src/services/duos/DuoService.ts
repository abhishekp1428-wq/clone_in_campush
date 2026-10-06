import type { DiscoveryCard, ReportReason } from "@/services/discovery/DiscoveryService";
import type { ActivitySummary, ConversationSummary, DuoId } from "@/types";

/** The student's own state in a Duo (never shown to the other person). */
export interface DuoMemberState {
  /** Epoch ms, stamped by the server; null = never. */
  lastSeenAt: number | null;
  momentsSeenAt: number | null;
  muted: boolean;
}

/** A Duo as its member sees it now (the server's). */
export interface DuoSnapshot {
  /** Also its match's id. */
  id: DuoId;
  createdAt: number;
  /** Changes whenever the Duo's shared state does. */
  version: number;
  partner: DiscoveryCard;
  me: DuoMemberState;
  conversation: ConversationSummary;
  activity: ActivitySummary;
  /** The first-hangout run pinned as "our plan", if any. */
  savedPlanRunId: string | null;
}

/**
 * The Duo on the server: only its two members reach it, and only while it's
 * open. Failures are ApiErrors: `duo_not_found` (404: not theirs, or the other
 * person is unavailable), `duo_ended` (410: unmatched, blocked or closed; never
 * why), `rate_limited`.
 */
export interface DuoService {
  get(duoId: DuoId, signal?: AbortSignal): Promise<DuoSnapshot>;
  /** The student has now seen the Duo and/or its newest moments (server time). */
  markSeen(duoId: DuoId, seen: { duo?: boolean; moments?: boolean }): Promise<DuoMemberState>;
  setMuted(duoId: DuoId, muted: boolean): Promise<DuoMemberState>;
  /** Reports the other person in this Duo to moderators. The Duo carries on. */
  report(duoId: DuoId, reason: ReportReason, detail: string): Promise<void>;
}
