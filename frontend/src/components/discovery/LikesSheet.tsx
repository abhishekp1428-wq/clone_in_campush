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
              className="min-h-12 rounded-full bg-foreground text-sm font-semibold text-background tap"
            >
              View Crush+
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
          You can keep discovering while your likes reset. Viewing profiles, passing
          and your Duos are always free.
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
                of {quota.allowance} left {periodLabel(plan.period)}
              </span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Only likes count. Passing and browsing never do.
            </p>
          </div>
        </div>
      )}
      {quota !== null && (
        <p className="mt-4 text-xs text-muted-foreground">
          {plan.name} · Your {quota.allowance} likes refresh on {formatResetDay(quota.periodEnd)}.
        </p>
      )}
    </BottomSheet>
  );
}
