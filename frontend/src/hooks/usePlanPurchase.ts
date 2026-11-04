import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "@/services/api";
import { paymentService } from "@/services";
import type { Subscription } from "@/services/payments/PaymentService";
import { CheckoutDismissed, openCheckout } from "@/services/payments/razorpayCheckout";
import { inWebView } from "@/lib/platform";
import type { PlanId } from "@/types";

export type PurchaseStage = "idle" | "starting" | "paying" | "verifying";

/**
 * Buying a plan.
 *
 * The stages exist because a real payment has them: asking our server for an
 * order, the student in Razorpay's sheet, and then our server verifying what
 * came back. Only the last one decides anything — until it returns, the plan
 * has not changed, so the screen never shows the new plan early.
 */
export function usePlanPurchase(onChanged?: (plan: Subscription) => void) {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [stage, setStage] = useState<PurchaseStage>("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    paymentService
      .current(controller.signal)
      .then((current) => {
        if (!controller.signal.aborted) setSubscription(current);
      })
      .catch(() => undefined); // the plans still show; buying reports its own errors
    return () => {
      alive.current = false;
      controller.abort();
    };
  }, []);

  const buy = useCallback(
    async (planId: PlanId, identity: { name?: string; email?: string } = {}) => {
      setProblem(null);
      // One key per attempt: a retry after a dropped connection reuses the
      // order the server already made instead of creating a second one.
      const key = crypto.randomUUID();
      try {
        setStage("starting");
        const checkout = await paymentService.startCheckout(planId, key);

        setStage("paying");
        // In a WebView the payment finishes on another page: the server takes
        // Razorpay's redirect at /v1/payments/callback and brings the student
        // back to /plan?payment=…, which the Plan page reports on. This origin
        // is the API's too (Caddy serves both).
        const returnTo = inWebView() ? `${window.location.origin}/v1/payments/callback` : undefined;
        const result = await openCheckout(checkout, identity, { returnTo });

        setStage("verifying");
        const now = await paymentService.confirm(result);
        if (!alive.current) return;
        setSubscription(now);
        onChanged?.(now);
        return now;
      } catch (error) {
        if (!alive.current) return;
        // Closing the sheet is not a failure worth an error message.
        if (!(error instanceof CheckoutDismissed)) setProblem(describeError(error));
        return;
      } finally {
        if (alive.current) setStage("idle");
      }
    },
    [onChanged],
  );

  return { subscription, stage, busy: stage !== "idle", problem, buy };
}
