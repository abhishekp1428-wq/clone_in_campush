export type PlanId = "free" | "crush_weekly" | "crush_plus_monthly";

/** How often a plan's likes refill. */
export type PlanPeriod = "week" | "month";

export interface Plan {
  id: PlanId;
  name: string;
  /** Display price, e.g. "₹49 / week". */
  price: string;
  /** Display quota, e.g. "15 swaps / week". */
  quota: string;
  tagline: string;
  features: string[];
  /** Swaps granted per period; null when the plan has no ceiling. */
  likes: number | null;
  /** Messages per period, and uses of the rooms and activities. Null is unlimited. */
  messages: number | null;
  featureUses: number | null;
  period: PlanPeriod;
  badge?: string;
  /**
   * False while the server cannot actually bill this plan, so the screen can
   * say so instead of opening a checkout that will be refused. The server
   * refuses it too (`422 plan_not_purchasable`): this only saves the trip.
   */
  purchasable?: boolean;
}

/**
 * Likes in the current period, as the server counts them (the app never decides
 * whether a like is allowed). Only likes spend it; passing and browsing never do.
 */
export interface LikeQuota {
  planId: PlanId;
  /** Null on a plan with no ceiling: there is nothing counting down. */
  allowance: number | null;
  used: number;
  /** Everything left to spend: the period's swaps plus `bonus`. */
  remaining: number | null;
  /** Earned swaps (an approved ID check, an invite). They never expire, and go after the plan's. */
  bonus: number;
  /** False on Free, whose swaps are once per student: `periodEnd` is then not a refill. */
  refills: boolean;
  /** Epoch ms when the current period started (or starts, before the first like). */
  periodStart: number;
  /** Epoch ms when likes refill. */
  periodEnd: number;
  /**
   * How long one message may be on this plan; null is the app's own maximum.
   * Free's is short on purpose: at full length its single message is not an
   * opener but one free delivery of a phone number.
   */
  messageCharLimit: number | null;
}
