import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Plan, PlanId } from "@/types";

/** Each plan is its own sheet of paper. */
const PLAN_SHEET: Readonly<Record<string, string>> = {
  free: "bg-paper",
  crush_weekly: "bg-primary",
  crush_plus_monthly: "bg-marigold",
};

interface PlanCardProps {
  plan: Plan;
  selected: boolean;
  /** Choosing the plan (onboarding): the whole card is the button. */
  onSelect?: (id: PlanId) => void;
  /** Marks the plan the student is on now. */
  current?: boolean;
  /**
   * What the card offers, at its foot (the Plans screen: a Buy button, or why
   * there isn't one). With it, the card is a sheet holding that button rather
   * than a button itself.
   */
  action?: ReactNode;
}

const SHEET = "relative w-full rounded-[1.1rem] p-5 text-left text-ink card-shadow transition-shadow duration-200";

export function PlanCard({ plan, selected, onSelect, current = false, action }: PlanCardProps) {
  const details = useId();
  const sheet = cn(
    SHEET,
    PLAN_SHEET[plan.id] ?? "bg-paper",
    selected && "ring-[3px] ring-foreground ring-offset-2 ring-offset-background",
  );
  if (action !== undefined) {
    return (
      <section aria-labelledby={`${details}-name`} className={sheet}>
        <Contents plan={plan} current={current} details={details} />
        <div className="mt-4">{action}</div>
      </section>
    );
  }
  return (
    <motion.button
      type="button"
      onClick={() => onSelect?.(plan.id)}
      whileTap={{ scale: 0.985 }}
      aria-pressed={selected}
      // A short name to find it by; the tagline and features describe it.
      aria-label={`${plan.name}, ${plan.price}, ${plan.quota}${current ? ", your current plan" : ""}`}
      aria-describedby={details}
      className={sheet}
    >
      <Contents plan={plan} current={current} details={details} />
    </motion.button>
  );
}

function Contents({ plan, current, details }: { plan: Plan; current: boolean; details: string }) {
  return (
    <>
      {(plan.badge || current) && (
        <span
          className={cn(
            "absolute -top-2.5 right-4 rounded-[0.5rem] bg-ink px-2.5 py-0.5 text-[0.8rem] font-semibold text-paper",
          )}
        >
          {current ? "Current plan" : plan.badge}
        </span>
      )}
      <div className="flex items-baseline justify-between">
        <p id={`${details}-name`} className="font-title text-[1.35rem] leading-none">
          {plan.name}
        </p>
        <p className="font-shout text-[2.1rem] leading-none">{plan.price}</p>
      </div>
      <p className="mt-1 text-[0.95rem] font-semibold">{plan.quota}</p>
      <div id={details}>
        <p className="mt-2 text-[1rem] font-medium leading-snug">{plan.tagline}</p>
        <ul className="mt-3 space-y-1.5">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-center gap-2 text-[0.95rem] leading-snug">
              <Check className="h-4 w-4 shrink-0" strokeWidth={3} aria-hidden />
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
