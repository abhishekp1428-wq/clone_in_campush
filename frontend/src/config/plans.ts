import type { Plan, PlanId, PlanPeriod } from "@/types";

// How the plans are presented (the landing page, Help, onboarding and the Plan
// page). The numbers mirror the server's `plans` table, which alone decides
// every allowance; backend/tests/likes/test_plan_catalogue.py keeps the two in
// step. Buying one goes through Razorpay Checkout; the entitlement is granted
// by the server after it verifies the payment (see src/hooks/usePlanPurchase.ts).
//
// Campus and Confessions are open to everyone on every tier and are never
// counted — they are what makes the app worth opening without paying. Neither is
// liking back someone who already liked you: that's a match, on every plan.
//
// Every paid plan is one payment for one period (7 days, or 30): nothing renews,
// so there is nothing to cancel. Free's swaps are five per student, once.
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    quota: "5 swaps to start",
    tagline: "Enough to see whether your campus is here.",
    features: [
      "5 swaps to start (they don't refill)",
      "See who liked you most recently",
      "Liking back is always free",
      "1 message a week, then chat locks",
      "One go a week at the rooms and games",
      "Campus and Confessions, always",
    ],
    likes: 5,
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
      "10 messages",
      "10 goes at the rooms and games",
      "One payment, no auto-renew",
    ],
    likes: 15,
    messages: 10,
    featureUses: 10,
    period: "week",
  },
  {
    id: "crush_plus_monthly",
    name: "Crush+",
    price: "₹99 / month",
    quota: "40 swaps / month",
    tagline: "A month of talking without counting.",
    features: [
      "40 swaps for 30 days",
      "See everyone who likes you",
      "Unlimited chat",
      "Every room and game, unlimited",
      "See who's active now",
      "Customise your profile",
      "Audio call — coming soon",
    ],
    likes: 40,
    messages: null,
    featureUses: null,
    period: "month",
    badge: "Unlimited chat",
  },
];

export const PLAN_IDS: readonly PlanId[] = PLANS.map((plan) => plan.id);

const FREE_PLAN: Plan = PLANS[0] ?? {
  id: "free",
  name: "Free",
  price: "₹0",
  quota: "5 swaps to start",
  tagline: "",
  features: [],
  likes: 5,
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
