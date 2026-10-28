import type { Plan, PlanId, PlanPeriod } from "@/types";

// How the plans are presented (the landing page, Help, onboarding and the Plan
// page). The numbers mirror the server's `plans` table, which alone decides
// every allowance; backend/tests/likes/test_plan_catalogue.py keeps the two in
// step. Buying one goes through Razorpay Checkout; the entitlement is granted
// by the server after it verifies the payment (see src/hooks/usePlanPurchase.ts).
//
// Campus and Confessions are open to everyone on every tier and are never
// counted — they are what makes the app worth opening without paying.
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    quota: "5 swaps / week",
    tagline: "Enough to see whether your campus is here.",
    features: [
      "5 swaps a week",
      "1 message, then chat locks",
      "One go at the rooms and games",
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
      "15 swaps a week",
      "10 messages a week",
      "10 goes at the rooms and games",
      "Campus and Confessions, always",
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
    quota: "Unlimited",
    tagline: "Everything, with nothing counting down.",
    features: [
      "Unlimited swaps",
      "Unlimited chat",
      "Every room and game, unlimited",
      "See who's active now",
      "Customise your profile",
      "Audio call — coming soon",
    ],
    likes: null,
    messages: null,
    featureUses: null,
    period: "month",
    badge: "Everything, unlimited",
    // A recurring plan needs a Razorpay subscription created against a plan in
    // their dashboard (MW-044), which is not wired up yet. The server refuses
    // this plan rather than charge for a subscription nobody can cancel.
    purchasable: false,
  },
];

export const PLAN_IDS: readonly PlanId[] = PLANS.map((plan) => plan.id);

const FREE_PLAN: Plan = PLANS[0] ?? {
  id: "free",
  name: "Free",
  price: "₹0",
  quota: "5 swaps / week",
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
