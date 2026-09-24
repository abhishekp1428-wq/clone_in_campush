// The like quota: a plan grants N likes per week or month. Only likes spend it;
// passing, viewing and browsing never do. Periods roll over locally.
import type { LikeQuota, Plan, PlanPeriod } from "@/types";

const DAY_MS = 86_400_000;

const PERIOD_MS: Readonly<Record<PlanPeriod, number>> = {
  week: 7 * DAY_MS,
  month: 30 * DAY_MS,
};

/** A full quota for `plan`, starting now. */
export function freshQuota(plan: Plan, now: number): LikeQuota {
  return { remaining: plan.likes, periodStart: now };
}

/** When the current period ends and likes refill (epoch ms). */
export function quotaResetsAt(quota: LikeQuota, plan: Plan): number {
  return quota.periodStart + PERIOD_MS[plan.period];
}

/** Refills the quota if its period has ended; otherwise returns it unchanged. */
export function refreshQuota(quota: LikeQuota, plan: Plan, now: number): LikeQuota {
  return now >= quotaResetsAt(quota, plan) ? freshQuota(plan, now) : quota;
}

/** "5 likes left", "1 like left", "No likes left". */
export function likesLeftLabel(remaining: number): string {
  if (remaining <= 0) return "No likes left";
  return `${remaining} ${remaining === 1 ? "like" : "likes"} left`;
}

/** "Mon, 29 Sep" in the viewer's locale. */
export function formatResetDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
