import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Rise } from "@/components/motion/Rise";
import { InviteCodeField } from "@/components/onboarding/InviteCodeField";
import { PlanCard } from "@/components/plan/PlanCard";
import { PLANS } from "@/config/plans";
import { canPurchaseHere } from "@/lib/platform";
import type { Plan, PlanId } from "@/types";

// "Choose how you want to explore." — free is always a clear, easy path.
// Choosing a paid plan finishes onboarding and opens that plan's payment; the
// student is on Free until the server has verified it, so walking away from the
// payment costs them nothing. A plan that can't be bought yet says so.
export function PlanScreen({ onChoose }: { onChoose: (plan: Plan) => void }) {
  const [selectedId, setSelectedId] = useState<PlanId | null>(null);
  const plan = PLANS.find((p) => p.id === selectedId);
  // The iOS app sells nothing (Apple's rule): a paid plan starts on Free there.
  const buyable = (p: Plan) => p.id !== "free" && p.purchasable !== false && canPurchaseHere();

  return (
    <div className="flex min-h-app flex-col px-6 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <h1 className="font-display text-3xl leading-tight">
          Choose how you want to explore.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Start free or get more room to discover your campus.
        </p>

        <div className="mt-6 space-y-3">
          {PLANS.map((p, i) => (
            <Rise key={p.id} index={i + 2}>
              <PlanCard
                plan={p}
                selected={selectedId === p.id}
                onSelect={setSelectedId}
              />
            </Rise>
          ))}
        </div>

        <div className="mt-5">
          <InviteCodeField />
        </div>

        <div className="mt-auto pt-6">
          <AnimatePresence mode="wait">
            {plan ? (
              <motion.div
                key="cta"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.25 }}
              >
                {plan.id !== "free" && (
                  <div className="mb-3 flex items-center gap-2.5 rounded-2xl bg-primary/10 px-4 py-3 text-sm">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-primary-ink" />
                    {plan.purchasable === false ? (
                      <span>
                        <span className="font-semibold">{plan.name} isn't open yet.</span>{" "}
                        <span className="text-muted-foreground">
                          You'll start on Free. Crush is available now.
                        </span>
                      </span>
                    ) : !canPurchaseHere() ? (
                      <span>
                        <span className="font-semibold">Plans can't be bought in this app.</span>{" "}
                        <span className="text-muted-foreground">You'll start on Free.</span>
                      </span>
                    ) : (
                      <span>
                        <span className="font-semibold">Next, you'll pay in your browser.</span>{" "}
                        <span className="text-muted-foreground">
                          On our secure payment page, through Razorpay. Free stays yours if you
                          change your mind.
                        </span>
                      </span>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onChoose(plan)}
                  className="w-full rounded-full bg-primary py-4 text-sm font-semibold text-ink transition hover:bg-primary/90 tap"
                >
                  {buyable(plan) ? `Continue to ${plan.name} · ${plan.price}` : "Start free"}
                </button>
              </motion.div>
            ) : (
              <motion.p
                key="hint"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-center text-xs text-muted-foreground"
              >
                Tap a plan to choose it. You can start free — no card needed.
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
