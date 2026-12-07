import type { DiscoveryCard, ReportReason } from "@/services/discovery/DiscoveryService";
import type {
  ActivitySummary,
  AfterDark,
  Board,
  BoardKind,
  ConversationSummary,
  DuoGames,
  DuoId,
  DuoNaming,
  MomentKind,
} from "@/types";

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
  /** What the Duo has played of each game; a game not played is absent. */
  games: DuoGames;
  /** The first-hangout run pinned as "our plan", if any. */
  savedPlanRunId: string | null;
  /** Both After dark switches: the shelf shows only while both are on. */
  afterDark: AfterDark;
  naming: DuoNaming;
}

/**
 * The Duo on the server: only its two members reach it, and only while it's
 * open. Failures are ApiErrors: `duo_not_found` (404: not theirs, or the other
 * person is unavailable), `duo_ended` (410: unmatched, blocked or closed; never
 * why), `rate_limited`.
 */
/**
 * One thing the two of them did together, as the server kept it.
 *
 * The words belong to the app: `sourceKey` points at the run, track or film the
 * moment came from, which the client already has, so the server stores the
 * memory rather than a sentence about it.
 */
export interface ServerMoment {
  id: string;
  kind: MomentKind;
  /** "run:<id>", "song:<trackId>" or "scene:<movieId>". */
  sourceKey: string;
  runId: string | null;
  createdAt: number;
}

/** A page of a Duo's history, newest first. */
export interface MomentsPage {
  items: ServerMoment[];
  /**
   * Pass both back to continue; null when the history is complete. The cursor
   * is the pair because two activities can finish in the same microsecond, and
   * a timestamp alone would skip one of them across a page boundary.
   */
  nextBefore: string | null;
  nextBeforeId: string | null;
}

export interface DuoService {
  get(duoId: DuoId, signal?: AbortSignal): Promise<DuoSnapshot>;
  /** The Duo's shared moments, newest first (DU4). */
  moments(
    duoId: DuoId,
    params?: {
      before?: string;
      beforeId?: string;
      limit?: number;
      signal?: AbortSignal;
    },
  ): Promise<MomentsPage>;
  /** The student has now seen the Duo and/or its newest moments (server time). */
  markSeen(duoId: DuoId, seen: { duo?: boolean; moments?: boolean }): Promise<DuoMemberState>;
  setMuted(duoId: DuoId, muted: boolean): Promise<DuoMemberState>;
  /** The student's own After dark switch; the server answers with both. */
  setAfterDark(duoId: DuoId, on: boolean): Promise<AfterDark>;
  /** Proposes a name; it's the Duo's once the other member accepts. */
  proposeName(duoId: DuoId, name: string): Promise<DuoNaming>;
  /** Accepts (the other member) or declines (either) the waiting name. */
  answerName(duoId: DuoId, accept: boolean): Promise<DuoNaming>;
  /** The student's own leaderboard switches for the Duo. */
  setBoard(duoId: DuoId, change: { hidden?: boolean; showName?: boolean }): Promise<DuoNaming>;
  /** This week's leaderboard on the Duo's campus, and the Duo's own place. */
  board(duoId: DuoId, kind: BoardKind, signal?: AbortSignal): Promise<Board>;
  /** Reports another Duo's name on the board (three reports take a name down). */
  reportName(duoId: DuoId): Promise<void>;
  /** Reports the other person in this Duo to moderators. The Duo carries on. */
  report(duoId: DuoId, reason: ReportReason, detail: string): Promise<void>;
}
