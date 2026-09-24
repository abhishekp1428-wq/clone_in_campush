export type PlanId = "free" | "crush_plus_weekly" | "crush_plus_monthly";

/** How often a plan's likes refill. */
export type PlanPeriod = "week" | "month";

export interface Plan {
  id: PlanId;
  name: string;
  /** Display price, e.g. "₹29 / week". */
  price: string;
  /** Display quota, e.g. "25 likes / week". */
  quota: string;
  tagline: string;
  features: string[];
  /** Likes granted per period. */
  likes: number;
  period: PlanPeriod;
  badge?: string;
}

/** Likes left in the current period. Only likes spend it; passing and browsing never do. */
export interface LikeQuota {
  remaining: number;
  /** Epoch ms when the current period started. */
  periodStart: number;
}
