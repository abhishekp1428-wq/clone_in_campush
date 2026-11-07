import { Check } from "lucide-react";
import { PLANS } from "@/config/plans";
import { cn } from "@/lib/utils";
import { GetAppButton } from "../components/GetApp";
import { ANCHOR, CONTAINER, FIELD, SECTION_Y, TYPE } from "../tokens";

/** "₹49 / week" → amount and period; the free plan is "₹0". */
function priceParts(price: string): { amount: string; period: string } {
  const [amount = price, period = ""] = price.split(" / ");
  return { amount, period: period ? `a ${period}` : "" };
}

const SHEETS = ["bg-card text-foreground ring-1 ring-border", "bg-primary text-ink", "bg-marigold text-ink"] as const;

export function Plans() {
  const f = FIELD.board;
  return (
    <section id="plans" aria-labelledby="plans-title" className={cn(f.bg, SECTION_Y, ANCHOR)}>
      <div className={CONTAINER}>
        <div className="max-w-[44rem]">
          <h2 id="plans-title" className={TYPE.h2}>
            Free to start. Pay only for more room.
          </h2>
          <p className={cn(TYPE.lead, f.muted, "mt-5")}>
            A swap is a like. Browsing and passing never cost anything, and Campus and Confessions
            are free on every plan.
          </p>
        </div>

        <ul className="mt-10 grid grid-cols-1 gap-4 sm:mt-14 md:grid-cols-3">
          {PLANS.map((plan, i) => {
            const { amount, period } = priceParts(plan.price);
            return (
              <li key={plan.id} className={cn("flex flex-col rounded-[1.25rem] p-6 card-shadow", SHEETS[i])}>
                <h3 className="font-title text-[1.5rem] leading-none">{plan.name}</h3>
                <p className="mt-4 flex items-baseline gap-1.5">
                  <span className="font-shout text-[4rem] leading-none">{amount}</span>
                  {period && <span className="text-[1.1rem] font-semibold">{period}</span>}
                </p>
                <p className="mt-3 text-[1.075rem] font-medium leading-snug">{plan.tagline}</p>
                <ul className="mt-4 space-y-1.5 text-[1.025rem] leading-snug">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check className="mt-1 h-4 w-4 shrink-0" strokeWidth={3} aria-hidden />
                      {feature}
                    </li>
                  ))}
                </ul>
                {plan.purchasable === false && (
                  /* The server refuses this plan until monthly billing is set
                     up, so the page says so rather than advertising something
                     checkout will turn down. */
                  <p className="mt-auto pt-4 text-[1rem] font-semibold">Monthly billing opens soon.</p>
                )}
              </li>
            );
          })}
        </ul>
        <GetAppButton size="lg" className="mt-8 w-full sm:w-auto">
          Start free
        </GetAppButton>
      </div>
    </section>
  );
}
