import { ArrowLeft, Heart, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { PlanCard } from "@/components/plan/PlanCard";
import { useToast } from "@/components/ui/use-toast";
import { periodLabel, PLAN_IDS, planFor, PLANS } from "@/config/plans";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { SwapPacks } from "@/components/plan/SwapPacks";
import { usePlanPurchase } from "@/hooks/usePlanPurchase";
import { formatResetDay } from "@/lib/likeQuota";
import { useApp } from "@/state/useApp";
import type { PlanId } from "@/types";
import { InlineError } from "@/components/ui/Feedback";
import { paymentFailure } from "@/lib/paymentReturn";

const STAGE_LABEL: Record<string, string> = {
  starting: "Setting up…",
  paying: "Waiting for payment…",
  verifying: "Confirming your payment…",
};

/**
 * Likes & plan: the quota the server counts, and buying a plan.
 *
 * The plan the student holds is the server's answer, never this screen's: it is
 * granted only after the server verifies the payment's signature against the
 * order it created, so the new quota is read back rather than assumed.
 *
 * `?plan=` preselects one, which is how onboarding hands over a student who
 * chose a paid plan there.
 */
export default function PlanPage() {
  const { plan, likeQuota, currentUser, refreshQuota } = useApp();
  const { toast } = useToast();
  const back = useBackNavigation(ROUTES.profile);
  const current = planFor(plan);
  const [params, setParams] = useSearchParams();
  const asked = params.get("plan");
  const [selectedId, setSelectedId] = useState<PlanId>(
    PLAN_IDS.find((id) => id === asked) ?? current.id,
  );

  const { subscription, stage, busy, problem, buy, buySwaps } = usePlanPurchase(() => {
    // The quota comes with the plan, so both are re-read from the server.
    refreshQuota();
  });

  // Back from Razorpay's redirect (the Android app pays that way): the server
  // has already decided, so say what it decided — once, then tidy the URL so a
  // reload doesn't say it again.
  const [returned, setReturned] = useState<string | null>(null);
  useEffect(() => {
    const outcome = params.get("payment");
    if (outcome === null) return;
    if (outcome === "success") {
      refreshQuota();
      toast(
        params.get("bought") === "swaps"
          ? { title: "Payment confirmed", description: "Your swaps are added." }
          : { title: "Payment confirmed", description: "Your plan is active now." },
      );
    } else {
      setReturned(paymentFailure(params.get("reason")));
    }
    setParams({}, { replace: true });
  }, [params, setParams, refreshQuota, toast]);

  const chosen = planFor(selectedId);
  const changed = selectedId !== current.id;
  // One plan at a time: a second purchase replaces the first rather than
  // extending it, so buying anything while one runs throws away days already
  // paid for. Someone who has run out wants add-on swaps, below, not another
  // week of the same plan.
  const planRunning = subscription?.active === true && subscription.validUntil !== null;
  const buyable =
    changed && !planRunning && chosen.id !== "free" && chosen.purchasable !== false;

  const purchase = async () => {
    const bought = await buy(selectedId, {
      name: currentUser?.name,
      email: currentUser?.email,
    });
    if (bought?.active && bought.validUntil !== null) {
      toast({
        title: `You're on ${planFor(bought.planId as PlanId).name}`,
        description: `Paid and confirmed. It's yours until ${formatResetDay(bought.validUntil)}.`,
      });
    }
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/[0.97] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-card"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="font-title text-lg">Likes &amp; plan</h1>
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
                    : likeQuota.refills
                      ? `swaps left ${periodLabel(current.period)}`
                      : "swaps left"}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {current.name}
                {likeQuota.allowance !== null &&
                  (likeQuota.refills
                    ? ` · refreshes ${formatResetDay(likeQuota.periodEnd)}`
                    : " · these don't refill")}
                {likeQuota.bonus > 0 && ` · ${likeQuota.bonus} of them bonus`}
              </p>
            </div>
          )}
        </div>
        {returned && (
          // Back from the bank with a refusal: said first, where the student
          // lands, rather than beside a buy button further down the page.
          <InlineError
            title="That payment didn't go through."
            detail={`${returned} Nothing has changed; you can try again below.`}
            className="mt-4"
          />
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Your plan sets your swaps, your messages and your goes at the rooms and games. Browsing,
          passing and Campus are always free, and so is liking back someone who
          already likes you.
        </p>

        {subscription?.active && subscription.validUntil !== null && (
          // A paid plan is one period, bought once: nothing renews, so there is
          // nothing to cancel, and the date is when it simply ends.
          <div
            role="status"
            className="mt-4 flex items-start gap-3 rounded-2xl bg-card p-4 text-sm ring-1 ring-border"
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary-ink" aria-hidden />
            <p>
              <span className="font-semibold">
                {planFor(subscription.planId as PlanId).name} is active until{" "}
                {formatResetDay(subscription.validUntil)}.
              </span>{" "}
              <span className="text-muted-foreground">
                It doesn't renew on its own, and nothing else can be bought until it ends.
                  Need more swaps before then? Add some below.
              </span>
            </p>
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

        {/* The answer to running out mid-plan, now that buying a plan again is
            refused while one is running. */}
        <SwapPacks
          busy={busy}
          busyLabel={STAGE_LABEL[stage] ?? "Working…"}
          onBuy={async (packId) => {
            const bought = await buySwaps(packId, {
              name: currentUser?.name,
              email: currentUser?.email,
            });
            if (bought) await refreshQuota();
            return bought;
          }}
        />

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
            <p className="mt-2.5 flex items-start gap-2 text-[0.77rem] text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
              <span>
                Payment is handled by Razorpay, and nothing renews by itself. Your new swaps appear
                once the payment is confirmed.
              </span>
            </p>
          </div>
        )}

        {changed && chosen.purchasable === false && (
          <p className="mt-5 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-border">
            Monthly billing isn't open yet. Crush gives you 15 swaps a week in the
            meantime.
          </p>
        )}

        {changed && chosen.id === "free" && (
          <p className="mt-5 rounded-2xl bg-card px-4 py-3 text-sm text-muted-foreground ring-1 ring-border">
            {current.name} stays until the period you paid for ends, then Free takes over.
          </p>
        )}
        <div className="h-6" />
      </div>
    </div>
  );
}
