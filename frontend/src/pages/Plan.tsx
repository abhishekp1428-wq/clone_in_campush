import { ArrowLeft, Heart, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ROUTES } from "@/app/routes";
import { PlanCard } from "@/components/plan/PlanCard";
import { useToast } from "@/components/ui/use-toast";
import { periodLabel, planFor, PLANS } from "@/config/plans";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { formatResetDay, quotaResetsAt } from "@/lib/likeQuota";
import { useApp } from "@/state/useApp";
import type { PlanId } from "@/types";

/** Likes & plan. Frontend-only: switching plans never takes payment. */
export default function PlanPage() {
  const { plan, likeQuota, choosePlan } = useApp();
  const { toast } = useToast();
  const back = useBackNavigation(ROUTES.profile);
  const current = planFor(plan);
  const [selectedId, setSelectedId] = useState<PlanId>(current.id);
  const selected = planFor(selectedId);
  const changed = selectedId !== current.id;

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-display text-lg">Likes &amp; plan</h1>
      </div>

      <div className="mx-auto max-w-md px-4 py-5">
        <div className="flex items-center gap-4 rounded-2xl bg-card p-4 ring-1 ring-border">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary-ink">
            <Heart className="h-5 w-5 fill-current" aria-hidden />
          </span>
          <div>
            <p className="font-display text-2xl leading-none">
              {likeQuota.remaining}
              <span className="font-body text-sm text-muted-foreground">
                {" "}
                of {current.likes} likes left {periodLabel(current.period)}
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {current.name} · refreshes {formatResetDay(quotaResetsAt(likeQuota, current))}
            </p>
          </div>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Only likes use your quota. Browsing, viewing profiles, passing and your Duos are
          always free.
        </p>

        <div className="mt-6 space-y-3.5">
          {PLANS.map((option) => (
            <PlanCard
              key={option.id}
              plan={option}
              selected={selectedId === option.id}
              current={current.id === option.id}
              onSelect={setSelectedId}
            />
          ))}
        </div>

        {changed && (
          <div className="mt-5">
            {selected.id !== "free" && (
              <div className="mb-3 flex items-center gap-2.5 rounded-2xl bg-primary/10 px-4 py-3 text-sm">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
                <span className="text-muted-foreground">
                  Payment will be connected in the full version.
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                choosePlan(selected.id);
                toast({ title: `You're on ${selected.name}` });
                back();
              }}
              className="min-h-14 w-full rounded-full bg-foreground text-sm font-semibold text-background tap"
            >
              Switch to {selected.name}
            </button>
          </div>
        )}
        <div className="h-6" />
      </div>
    </div>
  );
}
