import { ArrowLeft, Heart, Loader2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { ROUTES } from "@/app/routes";
import { PlanCard } from "@/components/plan/PlanCard";
import { useToast } from "@/components/ui/use-toast";
import { periodLabel, planFor, PLANS } from "@/config/plans";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePlanPurchase } from "@/hooks/usePlanPurchase";
import { formatResetDay } from "@/lib/likeQuota";
import { useApp } from "@/state/useApp";
import type { PlanId } from "@/types";
import { InlineError } from "@/components/ui/Feedback";

const STAGE_LABEL: Record<string, string> = {
  starting: "Setting up…",
  paying: "Waiting for payment…",
  verifying: "Confirming your payment…",
};

/**
 * Likes & plan: the quota the server counts, and buying Crush+.
 *
 * The plan the student holds is the server's answer, never this screen's: it is
 * granted only after the server verifies the payment's signature against the
 * order it created, so the new quota is read back rather than assumed.
 */
export default function PlanPage() {
  const { plan, likeQuota, currentUser, refreshQuota } = useApp();
  const { toast } = useToast();
  const back = useBackNavigation(ROUTES.profile);
  const current = planFor(plan);
  const [selectedId, setSelectedId] = useState<PlanId>(current.id);

  const { subscription, stage, busy, problem, buy, cancel } = usePlanPurchase(() => {
    // The quota comes with the plan, so both are re-read from the server.
    refreshQuota();
  });

  const chosen = planFor(selectedId);
  const changed = selectedId !== current.id;
  const buyable = changed && chosen.id !== "free" && chosen.purchasable !== false;

  const purchase = async () => {
    const bought = await buy(selectedId, {
      name: currentUser?.name,
      email: currentUser?.email,
    });
    if (bought?.active) {
      toast({ title: "You're on Crush+", description: "Your new likes are ready." });
    }
  };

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
          {likeQuota === null ? (
            <p className="text-sm text-muted-foreground" role="status">
              Checking your likes…
            </p>
          ) : (
            <div>
              <p className="font-display text-2xl leading-none">
                {likeQuota.allowance === null ? "Unlimited" : likeQuota.remaining}
                <span className="font-body text-sm text-muted-foreground">
                  {" "}
                  {likeQuota.allowance === null
                    ? "swaps"
                    : `of ${likeQuota.allowance} swaps ${periodLabel(current.period)}`}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {current.name}
                {likeQuota.allowance !== null &&
                  ` · refreshes ${formatResetDay(likeQuota.periodEnd)}`}
              </p>
            </div>
          )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Only likes use your quota. Browsing, viewing profiles, passing and your Duos are
          always free.
        </p>

        {subscription?.active && subscription.validUntil !== null && (
          <div className="mt-4 rounded-2xl bg-card p-4 text-sm ring-1 ring-border">
            <p>
              {subscription.cancelAtPeriodEnd
                ? `Crush+ ends ${formatResetDay(subscription.validUntil)}. You keep it until then.`
                : `Crush+ renews ${formatResetDay(subscription.validUntil)}.`}
            </p>
            {!subscription.cancelAtPeriodEnd && (
              <button
                type="button"
                onClick={cancel}
                className="mt-2.5 text-xs font-semibold text-primary-ink underline underline-offset-2"
              >
                Cancel renewal
              </button>
            )}
          </div>
        )}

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

        {problem && (
          <InlineError title="That didn't go through." detail={problem} className="mt-4" />
        )}

        {buyable && (
          <div className="mt-5">
            <button
              type="button"
              onClick={purchase}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-foreground px-4 py-3.5 text-sm font-semibold text-background transition disabled:opacity-60 tap"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? (STAGE_LABEL[stage] ?? "Working…") : `Get ${chosen.name} · ${chosen.price}`}
            </button>
            <p className="mt-2.5 flex items-start gap-2 text-[0.7rem] text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
              <span>
                Payment is handled by Razorpay. Your new likes appear once the payment is
                confirmed.
              </span>
            </p>
          </div>
        )}

        {changed && chosen.purchasable === false && (
          <p className="mt-5 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-border">
            Monthly billing isn't open yet. Crush+ weekly gives you 25 swaps a week in the
            meantime.
          </p>
        )}

        {changed && chosen.id === "free" && (
          <p className="mt-5 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-border">
            Crush+ stays until the period you paid for ends, then Free takes over.
          </p>
        )}
        <div className="h-6" />
      </div>
    </div>
  );
}
