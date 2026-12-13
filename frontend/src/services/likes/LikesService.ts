import type { DiscoveryCard } from "@/services/discovery/DiscoveryService";
import type { DuoMemberState } from "@/services/duos/DuoService";
import type { ActivitySummary, ConversationSummary, LikeQuota, ProfileId } from "@/types";

/** Where the like was made: Discover's deck (the default) or the Set me up pick. */
export type LikeSource = "deck" | "pick";

/** liked: it counts (or already did); matched: they like the student too; noLikes: none left. */
export type LikeOutcome = "liked" | "matched" | "noLikes";

export interface LikeResult {
  outcome: LikeOutcome;
  quota: LikeQuota;
  /** Set when it's a match. */
  matchId: string | null;
}

export interface ServerMatch {
  /** Also the Duo's id. */
  matchId: string;
  /** Epoch ms. */
  createdAt: number;
  /** The Duo's version (its shared state). */
  version: number;
  /** The student's own state in the Duo: seen and muted. */
  me: DuoMemberState;
  /** The conversation at a glance: last message, unread, how far the other person has read. */
  conversation: ConversationSummary;
  /** Activities at a glance: how many runs, and one waiting to be revealed. */
  activity: ActivitySummary;
  /** Who the Duo is with. Null when they deleted their account (held 30 days). */
  card: DiscoveryCard | null;
  /** The other person deleted their account: show "Deleted account", nothing to send. */
  partnerDeleted: boolean;
  /** The other person's profile id (from the card, or given alone when it's empty). */
  partnerProfileId: string;
}

/**
 * Likes, the quota and matches: the server is the only authority. The app
 * shows the quota but never decides whether a like is allowed. Failures are
 * ApiErrors: `profile_not_found`, `already_passed`, `profile_required`.
 */
export interface LikesService {
  /** Likes someone. Retries of one tap reuse its key, so a like is never spent twice. */
  like(id: ProfileId, source?: LikeSource): Promise<LikeResult>;
  quota(): Promise<LikeQuota>;
  /**
   * Reads every page of the student's matches, newest first, handing each page to
   * `onPage` as it arrives; resolves once the last page has been handed over.
   */
  matches(onPage: (page: ServerMatch[]) => void): Promise<void>;
  unmatch(matchId: string): Promise<void>;
}
