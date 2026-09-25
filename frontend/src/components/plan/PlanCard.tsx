import { motion } from "framer-motion";
import { useId } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Plan, PlanId } from "@/types";

interface PlanCardProps {
  plan: Plan;
  selected: boolean;
  onSelect: (id: PlanId) => void;
  /** Marks the plan the student is on now. */
  current?: boolean;
}

export function PlanCard({ plan, selected, onSelect, current = false }: PlanCardProps) {
  const details = useId();
  return (
    <motion.button
      type="button"
      onClick={() => onSelect(plan.id)}
      whileTap={{ scale: 0.985 }}
      aria-pressed={selected}
      // A short name to find it by; the tagline and features describe it.
      aria-label={`${plan.name}, ${plan.price}, ${plan.quota}${current ? ", your current plan" : ""}`}
      aria-describedby={details}
      className={cn(
        "relative w-full rounded-3xl border p-5 text-left transition-[border-color,box-shadow] duration-200",
        selected
          ? "border-foreground bg-card card-shadow"
          : "border-border bg-card hover:border-foreground/25",
      )}
    >
      {(plan.badge || current) && (
        <span
          className={cn(
            "absolute -top-2.5 right-4 rounded-full px-2.5 py-0.5 text-[0.62rem] font-semibold",
            current ? "bg-foreground text-background" : "bg-primary-strong text-primary-foreground",
          )}
        >
          {current ? "Current plan" : plan.badge}
        </span>
      )}
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-semibold">{plan.name}</p>
        <p className="font-display text-xl">{plan.price}</p>
      </div>
      <p className="mt-1 text-xs font-semibold text-primary-ink">{plan.quota}</p>
      <div id={details}>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{plan.tagline}</p>
        <ul className="mt-3 space-y-1.5">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-center gap-2 text-xs text-foreground/80">
              <Check className="h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </motion.button>
  );
}
