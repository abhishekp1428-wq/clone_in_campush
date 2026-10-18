import type { Plan, PlanId, PlanPeriod } from "@/types";

// How the plans are presented (the landing page, Help, onboarding and the Plan
// page). The numbers mirror the server's `plans` table, which alone decides
// every quota; backend/tests/likes/test_plan_catalogue.py keeps the two in step.
// Buying one goes through Razorpay Checkout; the entitlement is granted by the
// server after it verifies the payment (see src/hooks/usePlanPurchase.ts).
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: "Free",
    price: "₹0",
    quota: "7 likes / week",
    tagline: "A simple way to meet people on your campus.",
    features: [
      "Discover people on your campus",
      "Like & pass",
      "Matches & Duos",
      "Full profile",
    ],
    likes: 7,
    period: "week",
  },
  {
    id: "crush_plus_weekly",
    name: "Crush+",
    price: "₹29 / week",
    quota: "25 likes / week",
    tagline: "More room to discover people you actually like.",
    features: [
      "25 likes / week",
      "Full discovery experience",
      "Matches & Duos",
      "Full profile",
    ],
    likes: 25,
    period: "week",
    badge: "Most flexible",
  },
  {
    id: "crush_plus_monthly",
    name: "Crush+ Monthly",
    price: "₹99 / month",
    quota: "100 likes / month",
    tagline: "More freedom to discover throughout the month.",
    features: [
      "100 likes / month",
      "Full discovery experience",
      "Matches & Duos",
      "Full profile",
    ],
    likes: 100,
    period: "month",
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
  quota: "7 likes / week",
  tagline: "",
  features: [],
  likes: 7,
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
