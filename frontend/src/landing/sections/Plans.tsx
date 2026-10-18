import { motion } from "framer-motion";
import { ROUTES } from "@/app/routes";
import { PLANS } from "@/config/plans";
import { cn } from "@/lib/utils";
import { CtaLink } from "../components/CtaLink";
import { SectionHeader } from "../components/SectionHeader";
import { ANCHOR, CONTAINER, EASE, IN_VIEW, SECTION_Y, SURFACE } from "../tokens";

/** "₹29 / week" → amount and period; the free plan is "₹0 forever". */
function priceParts(price: string): { amount: string; period: string } {
  const [amount = price, period = ""] = price.split(" / ");
  return { amount, period: period ? `/ ${period}` : "forever" };
}

export function Plans() {
  return (
    <section id="plans" aria-labelledby="plans-title" className={cn(SURFACE.day.bg, SECTION_Y, ANCHOR, "relative")}>
      <div className={CONTAINER}>
        <SectionHeader
          surface="day"
          align="center"
          title="Start free. Go further when you want."
          titleId="plans-title"
          lead="Only likes count toward your plan. Browsing, passing and viewing profiles are always free."
        />
        <ul className="mx-auto mt-12 grid max-w-5xl gap-3 sm:mt-14 sm:gap-4 md:grid-cols-3">
          {PLANS.map((plan, i) => {
            const { amount, period } = priceParts(plan.price);
            return (
              <motion.li
                key={plan.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={IN_VIEW}
                transition={{ duration: 0.7, ease: EASE, delay: i * 0.08 }}
                className={cn(
                  "relative flex flex-col rounded-[1.6rem] bg-background p-5 ring-1 transition-[box-shadow] duration-300 hover:shadow-[0_18px_40px_-20px_hsl(280_22%_13%/0.25)] sm:rounded-[1.8rem] sm:p-7",
                  plan.badge ? "ring-primary/35" : "ring-border",
                )}
              >
                {plan.badge && (
                  <span className="absolute right-5 top-5 rounded-full bg-primary/10 px-2.5 py-1 text-[0.68rem] font-semibold text-primary-ink">
                    {plan.badge}
                  </span>
                )}
                <p className="font-semibold">{plan.name}</p>
                <p className="mt-3 flex items-baseline gap-1.5 sm:mt-5">
                  <span className="font-display text-[2.5rem] sm:text-[2.8rem] leading-none tracking-tight">{amount}</span>
                  <span className="text-sm text-muted-foreground">{period}</span>
                </p>
                <p className="mt-3 text-sm font-semibold text-primary-ink">{plan.quota}</p>
                <p className="mt-2 text-sm sm:text-base leading-relaxed text-muted-foreground">{plan.tagline}</p>
                {plan.purchasable === false && (
                  /* The server refuses this plan until monthly billing is set
                     up, so the page says so rather than advertising something
                     checkout will turn down. */
                  <p className="mt-4 text-[0.8rem] font-medium text-muted-foreground">
                    Monthly billing opens soon.
                  </p>
                )}
              </motion.li>
            );
          })}
        </ul>
        <div className="mt-8 sm:mt-10 flex justify-center">
          <CtaLink to={ROUTES.signup} size="lg" className="w-full sm:w-auto">
            Start free
          </CtaLink>
        </div>
      </div>
    </section>
  );
}
