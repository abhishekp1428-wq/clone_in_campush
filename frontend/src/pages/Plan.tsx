import { ArrowLeft, Heart, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { PaymentProgress } from "@/components/plan/PaymentProgress";
import { PlanCard } from "@/components/plan/PlanCard";
import { SwapPacks } from "@/components/plan/SwapPacks";
import { InlineError } from "@/components/ui/Feedback";
import { periodLabel, PLAN_IDS, planFor, PLANS } from "@/config/plans";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { usePlanPurchase } from "@/hooks/usePlanPurchase";
import { formatResetDay } from "@/lib/likeQuota";
import { canPurchaseHere } from "@/lib/platform";
import { useApp } from "@/state/useApp";
import type { Plan, PlanId } from "@/types";

/**
 * Likes & plan: the quota the server counts, and buying a plan or swaps.
 *
 * Every paid plan has its own Buy button on its card. Buying opens our payment
 * page in the phone's browser (Razorpay doesn't run inside the app); this
 * screen then watches the order and says what happened. The plan the student
 * holds is always the server's answer, read back after it confirms.
 *
 * `?plan=` points at one plan (how onboarding hands over a student who chose
 * a paid plan): its card is brought into view.
 */
export default function PlanPage() {
  const { plan, likeQuota, refreshQuota } = useApp();
  const back = useBackNavigation(ROUTES.profile);
  const current = planFor(plan);
  const [params] = useSearchParams();
  const asked = PLAN_IDS.find((id) => id === params.get("plan")) ?? null;
  const purchase = usePlanPurchase(() => refreshQuota());
  const { subscription, pending, starting, busy, problem } = purchase;
  const forSale = canPurchaseHere();

  // Onboarding's choice, brought into view once.
  const askedCard = useRef<HTMLDivElement>(null);
  useEffect(() => {
    askedCard.current?.scrollIntoView({ block: "center" });
  }, []);

  // One plan at a time: a second purchase would replace the first rather than
  // extend it. Someone who has run out wants add-on swaps, below.
  const running = subscription?.active === true && subscription.validUntil !== null;
  const runningUntil = running && subscription?.validUntil ? subscription.validUntil : null;

  const actionFor = (option: Plan) => {
    if (option.id === "free") {
      return current.id === "free" ? undefined : (
        <p className="text-[0.9rem] font-medium">
          Free takes over when {current.name} ends
          {runningUntil !== null ? ` on ${formatResetDay(runningUntil)}` : ""}.
        </p>
      );
    }
    if (runningUntil !== null && subscription?.planId === option.id) {
      return (
        <p className="flex items-center gap-2 text-[0.95rem] font-semibold">
          <ShieldCheck className="h-4 w-4" aria-hidden />
          Active until {formatResetDay(runningUntil)}
        </p>
      );
    }
    if (option.purchasable === false) {
      return <p className="text-[0.9rem] font-medium">Opening soon.</p>;
    }
    if (!forSale) {
      return <p className="text-[0.9rem] font-medium">Plans can't be bought in this app.</p>;
    }
    const setting = starting === option.id;
    return (
      <button
        type="button"
        onClick={() => void purchase.buy(option.id as PlanId)}
        disabled={busy || runningUntil !== null}
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper transition disabled:opacity-50 tap"
      >
        {setting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {setting
          ? "Setting up…"
          : runningUntil !== null
            ? `Available after ${formatResetDay(runningUntil)}`
            : `Get ${option.name} · ${option.price}`}
      </button>
    );
  };

  return (
    <div className="min-h-app bg-background">
      <div className="sticky top-0 z-10 flex items-center gap-3 border-b border-border bg-background/97 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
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

        <PaymentProgress
          pending={pending}
          status={purchase.status}
          outcome={purchase.outcome}
          onReopen={purchase.reopen}
          onCancel={purchase.cancel}
          onDismiss={purchase.dismiss}
        />
        {problem && (
          <InlineError title="That didn't go through." detail={problem} className="mt-4" />
        )}

        <p className="mt-5 text-xs text-muted-foreground">
          Your plan sets your swaps, your messages and your goes at the rooms and games. Browsing,
          passing and Campus are always free, and so is liking back someone who already likes you.
        </p>

        <div className="mt-6 space-y-3.5">
          {PLANS.map((option) => (
            <div key={option.id} ref={option.id === asked ? askedCard : undefined}>
              <PlanCard
                plan={option}
                selected={option.id === asked && !running}
                current={current.id === option.id}
                action={actionFor(option)}
              />
            </div>
          ))}
        </div>

        {forSale && (
          <p className="mt-4 flex items-start gap-2 text-[0.77rem] text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-ink" aria-hidden />
            <span>
              You pay on our secure payment page in your browser, through Razorpay (UPI, cards and
              more). Each plan is one payment for its period and never renews by itself.
            </span>
          </p>
        )}

        {/* The answer to running out mid-plan, since buying a plan again is
            refused while one runs. */}
        <SwapPacks
          onBuy={(packId) => void purchase.buySwaps(packId)}
          busy={busy}
          startingId={starting}
          forSale={forSale}
        />
        <div className="h-6" />
      </div>
    </div>
  );
}
