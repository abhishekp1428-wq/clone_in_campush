import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Rise } from "@/components/motion/Rise";
import { PlanCard } from "@/components/plan/PlanCard";
import { PLANS } from "@/config/plans";
import type { Plan, PlanId } from "@/types";

// "Choose how you want to explore." — free is always a clear, easy path.
// Paid plans can't be bought yet (payments come later), so choosing one says so
// honestly and starts on Free; the server decides every student's plan.
export function PlanScreen({ onChoose }: { onChoose: (plan: Plan) => void }) {
  const [selectedId, setSelectedId] = useState<PlanId | null>(null);
  const plan = PLANS.find((p) => p.id === selectedId);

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
                    <span>
                      <span className="font-semibold">
                        {plan.name} isn't available yet.
                      </span>{" "}
                      <span className="text-muted-foreground">
                        Payments open soon. You'll start on Free, no card needed.
                      </span>
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onChoose(plan)}
                  className="w-full rounded-full bg-foreground py-4 text-sm font-semibold text-background transition hover:bg-foreground/90 tap"
                >
                  Start free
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
