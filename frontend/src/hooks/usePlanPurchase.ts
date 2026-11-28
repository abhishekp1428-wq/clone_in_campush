import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "@/services/api";
import { paymentService } from "@/services";
import type { Checkout, Subscription } from "@/services/payments/PaymentService";
import { CheckoutDismissed, openCheckout } from "@/services/payments/razorpayCheckout";
import { inWebView } from "@/lib/platform";
import type { PlanId } from "@/types";

export type PurchaseStage = "idle" | "starting" | "paying" | "verifying";

/** What a button says while a purchase is at each stage. */
export const STAGE_LABEL: Partial<Record<PurchaseStage, string>> = {
  starting: "Setting up…",
  paying: "Waiting for payment…",
  verifying: "Confirming your payment…",
};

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

  // The shared half of buying anything: open a checkout, show Razorpay's
  // sheet, hand the answer back for the server to verify. Only what is being
  // bought differs, so only that is passed in.
  const purchase = useCallback(
    async (
      open: (idempotencyKey: string) => Promise<Checkout>,
      identity: { name?: string; email?: string } = {},
    ) => {
      // One key per attempt: a retry after a dropped connection reuses the
      // order the server already made instead of creating a second one.
      const key = crypto.randomUUID();
      try {
        setStage("starting");
        const checkout = await open(key);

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

  const buy = useCallback(
    (planId: PlanId, identity: { name?: string; email?: string } = {}) =>
      purchase((key) => paymentService.startCheckout(planId, key), identity),
    [purchase],
  );

  /** Add-on swaps. True once the server has confirmed and granted them. */
  const buySwaps = useCallback(
    async (packId: string, identity: { name?: string; email?: string } = {}) =>
      (await purchase((key) => paymentService.startPackCheckout(packId, key), identity)) !==
      undefined,
    [purchase],
  );

  return { subscription, stage, busy: stage !== "idle", problem, buy, buySwaps };
}
