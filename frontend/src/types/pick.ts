import type { DiscoveryCard } from "@/services/discovery/DiscoveryService";

/** What "Set me up" can say right now (from the server). */
export type PickStatus = "ready" | "used" | "incomplete" | "none";

/** What a student still has to add before the server will pick someone. */
export type PickMissing = "photos" | "bio" | "prompts";

/** How a like on the pick is paid for: nothing on Free, a swap otherwise. */
export type PickCost = "free" | "swap";

/** The one person picked: their card with its reasons, and how the campus narrowed down. */
export interface SetMeUpPick {
  card: DiscoveryCard;
  /** Candidates, sharing an interest, same intention. A null is "a few". */
  counts: readonly [number | null, number | null, number | null];
  cost: PickCost;
  /** The student already liked them. */
  liked: boolean;
}

export interface PickState {
  status: PickStatus;
  /** Present for "ready" and "used". */
  pick: SetMeUpPick | null;
  /** Epoch ms: when the next pick is allowed. */
  nextAt: number;
  /** Only for "incomplete". */
  missing: PickMissing[];
}
