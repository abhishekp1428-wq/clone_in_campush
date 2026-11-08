import { Heart } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/app/routes";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { periodLabel, planFor } from "@/config/plans";
import { formatResetDay } from "@/lib/likeQuota";
import type { LikeQuota } from "@/types";

/** "info": the viewer tapped the likes counter. "blocked": they tried to like at zero. */
export type LikesSheetMode = "info" | "blocked";

interface LikesSheetProps {
  mode: LikesSheetMode | null;
  /** The server's count (null until it has answered). */
  quota: LikeQuota | null;
  onClose: () => void;
}

/**
 * Likes and plan, without pressure. At zero likes the viewer can still browse,
 * view profiles and use their Duos; this sheet says so and offers Crush+.
 */
export function LikesSheet({ mode, quota, onClose }: LikesSheetProps) {
  const navigate = useNavigate();
  const plan = planFor(quota?.planId ?? null);
  // null remaining is an unlimited plan, which is never out.
  const out = mode === "blocked" || (quota?.remaining != null && quota.remaining <= 0);
  const title =
    mode === "blocked"
      ? "You're out of swaps for now."
      : out
        ? "You've used your likes for now."
        : "Your likes";

  const viewPlans = () => {
    onClose();
    navigate(ROUTES.plan);
  };

  return (
    <BottomSheet
      open={mode !== null}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex flex-col gap-2">
          {plan.id === "free" || out ? (
            <button
              type="button"
              onClick={viewPlans}
              className="min-h-12 rounded-full bg-primary text-sm font-semibold text-ink tap"
            >
              See plans
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="min-h-12 rounded-full text-sm font-semibold text-foreground/80 ring-1 ring-border transition hover:bg-muted tap"
          >
            {out ? "Keep browsing" : "Got it"}
          </button>
        </div>
      }
    >
      {quota === null ? (
        <p className="text-sm text-muted-foreground" role="status">
          Checking your likes…
        </p>
      ) : out ? (
        <p className="text-sm text-muted-foreground">
          {quota.refills
            ? "You can keep discovering while your swaps refill. "
            : "Free swaps don't refill, but you can keep discovering. "}
          Liking back someone who already likes you is always free, and so are viewing profiles,
          passing and your Duos.
        </p>
      ) : (
        <div className="flex items-center gap-4 rounded-2xl bg-card p-4 ring-1 ring-border">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary-ink">
            <Heart className="h-5 w-5 fill-current" aria-hidden />
          </span>
          <div>
            <p className="font-display text-2xl leading-none">
              {quota.remaining}
              <span className="font-body text-sm text-muted-foreground">
                {" "}
                {quota.refills ? `left ${periodLabel(plan.period)}` : "left"}
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              A swap is a like. Passing and browsing never count.
            </p>
          </div>
        </div>
      )}
      {quota !== null && (
        <p className="mt-4 text-xs text-muted-foreground">
          {plan.name} ·{" "}
          {quota.refills
            ? `Your swaps refresh on ${formatResetDay(quota.periodEnd)}.`
            : "Free swaps don't refill."}
          {quota.bonus > 0 && ` ${quota.bonus} bonus ${quota.bonus === 1 ? "swap" : "swaps"} never expire.`}
        </p>
      )}
    </BottomSheet>
  );
}
