import type { SharedSignal } from "@/lib/sharedContext";
import type { DiscoveryPreferences, DiscoveryProfile, PickState, ProfileId } from "@/types";

/** Another student in Discover, with the reasons they're there (most useful first). */
export interface DiscoveryCard {
  profile: DiscoveryProfile;
  signals: SharedSignal[];
}

/** Why the deck is empty: nobody else here yet, nobody fits the filters, or all seen. */
export type DeckEmptyReason = "none" | "filtered" | "exhausted";

export interface FeedPage {
  cards: DiscoveryCard[];
  /** Pass it back for the next page; null when there's no more. */
  nextCursor: string | null;
  /** Only on an empty first page. */
  emptyReason: DeckEmptyReason | null;
}

export interface BlockedProfile {
  id: ProfileId;
  name: string;
  username: string;
  photo: string | undefined;
}

/** Profile report reasons (Phase 0 BR-54). */
export type ReportReason =
  | "fake_or_spam"
  | "inappropriate"
  | "harassment"
  | "not_a_student"
  | "other";

/**
 * Discover, server-side: the server decides who is eligible, in what order and
 * what two students share; the app only shows it. Failures are ApiErrors:
 * `profile_not_found`, `profile_required`, `cursor_invalid`, `already_liked`,
 * `filters_invalid`, `rate_limited`.
 */
export interface DiscoveryService {
  /** The next page of the deck (the first without a cursor). */
  feed(cursor: string | null, signal?: AbortSignal): Promise<FeedPage>;
  /** How many people these preferences would show right now. */
  count(preferences: DiscoveryPreferences, signal?: AbortSignal): Promise<number>;
  /** One person's card; `actionable` is false once they're decided on. */
  profile(id: ProfileId): Promise<{ card: DiscoveryCard; actionable: boolean }>;
  pass(id: ProfileId): Promise<void>;
  /** Takes back the last pass; null when there's nothing to undo. */
  undoPass(): Promise<DiscoveryCard | null>;
  /**
   * Puts someone back in the deck, at the front of it — the way back from a
   * Campus post for a person the student passed on and thought better of.
   * Rejects with `already_liked`, `already_matched` or `match_ended` when
   * there is nothing the deck can do for them.
   */
  seeAgain(id: ProfileId): Promise<void>;
  getPreferences(): Promise<DiscoveryPreferences>;
  savePreferences(preferences: DiscoveryPreferences): Promise<DiscoveryPreferences>;
  /**
   * People who like the student and are waiting for an answer, newest first.
   * On Free only the newest comes back; `hidden` counts the rest.
   */
  likesReceived(): Promise<{ cards: DiscoveryCard[]; hidden: number }>;
  /**
   * Set me up: this period's pick, or whether one can be made. Read once per
   * sheet open (it shares a rate limit with `makePick`). Never "none".
   */
  pickState(signal?: AbortSignal): Promise<PickState>;
  /**
   * Makes this period's pick, or returns the one already made; "none" when
   * nobody fits. The key makes a retried tap one pick. Rejects with
   * `profile_incomplete` when the profile isn't ready for it.
   */
  makePick(key: string): Promise<PickState>;
  block(id: ProfileId): Promise<void>;
  unblock(id: ProfileId): Promise<void>;
  blocked(): Promise<BlockedProfile[]>;
  report(id: ProfileId, reason: ReportReason, detail: string): Promise<void>;
}
