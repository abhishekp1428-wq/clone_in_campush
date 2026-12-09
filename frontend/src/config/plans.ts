import type { Plan, PlanId, PlanPeriod } from "@/types";

// How the plans are presented (the landing page, Help, onboarding and the Plan
// page). The numbers mirror the server's `plans` table, which alone decides
// every allowance; backend/tests/likes/test_plan_catalogue.py keeps the two in
// step. Buying one goes through Razorpay Checkout; the entitlement is granted
// by the server after it verifies the payment (see src/hooks/usePlanPurchase.ts).
//
// Campus is open to everyone on every tier and is never
// counted — they are what makes the app worth opening without paying. Neither is
// liking back someone who already liked you: that's a match, on every plan.
//
// Every paid plan is one payment for one period (7 days, or 30): nothing renews,
// so there is nothing to cancel. Free's swaps are seven per student, once.
//
// `likes` is the allowance of one window, which is usually the plan's period.
// Crush+ is the exception: bought for thirty days, it refills fifteen swaps
// every week, so a month cannot be spent on the first evening. Sixty is what
// that comes to across the month, and the features say so.
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    quota: "7 swaps to start",
    tagline: "Enough to see whether your campus is here.",
    features: [
      "7 swaps to start (they don't refill)",
      "See who liked you most recently",
      "Liking back is always free",
      "1 message a week, then chat locks",
      "One go a week at the rooms and games",
      "Campus, always",
    ],
    likes: 7,
    messages: 1,
    featureUses: 1,
    period: "week",
  },
  {
    id: "crush_weekly",
    name: "Crush",
    price: "₹49 / week",
    quota: "15 swaps / week",
    tagline: "A week of room to actually talk to people.",
    features: [
      "15 swaps for the week",
      "See everyone who likes you",
      "Unlimited messages",
      "10 goes at the rooms and games",
      "Audio call — coming soon",
      "One payment, no auto-renew",
    ],
    likes: 15,
    messages: null,
    featureUses: 10,
    period: "week",
  },
  {
    id: "crush_plus_monthly",
    name: "Crush+",
    price: "₹99 / month",
    quota: "15 swaps / week",
    tagline: "A month of talking without counting.",
    features: [
      "60 swaps across 30 days — 15 a week",
      "See everyone who likes you",
      "Unlimited messages",
      "Every room and game, unlimited",
      "See who's active now",
      "Customise your profile",
      "Audio and video call — coming soon",
    ],
    likes: 15,
    messages: null,
    featureUses: null,
    period: "month",
    badge: "Rooms and games, unlimited",
  },
];

export const PLAN_IDS: readonly PlanId[] = PLANS.map((plan) => plan.id);

/**
 * The packs of extra swaps, for the pages that describe what Campus Crush sells
 * (Terms, Refunds). The app itself lists them from the server, whose
 * `swap_packs` table decides the price; backend/tests/likes/test_plan_catalogue.py
 * keeps this in step with it. Swaps from a pack never expire.
 */
export const SWAP_PACKS: readonly { swaps: number; price: string }[] = [
  { swaps: 5, price: "₹19" },
  { swaps: 10, price: "₹35" },
  { swaps: 20, price: "₹59" },
];

const FREE_PLAN: Plan = PLANS[0] ?? {
  id: "free",
  name: "Free",
  price: "₹0",
  quota: "7 swaps to start",
  tagline: "",
  features: [],
  likes: 7,
  messages: 1,
  featureUses: 1,
  period: "week",
};

/** The plan for `id`; anyone without a plan is on Free. */
export function planFor(id: PlanId | null): Plan {
  return PLANS.find((plan) => plan.id === id) ?? FREE_PLAN;
}

/** "this week" / "this month". */
export function periodLabel(period: PlanPeriod): string {
  return period === "week" ? "this week" : "this month";
}
