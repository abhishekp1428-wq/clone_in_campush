import { CheckCircle2, ExternalLink, Loader2 } from "lucide-react";
import type { PendingPayment, PurchaseOutcome } from "@/hooks/usePlanPurchase";
import { formatResetDay } from "@/lib/likeQuota";
import { rupees } from "@/lib/money";
import type { FailureCode, OrderStatus, RefundBecause } from "@/services/payments/PaymentService";

/** Why an attempt didn't go through, in the student's words. */
const FAILURE_WORDS: Readonly<Record<FailureCode, string>> = {
  cancelled: "The payment was cancelled before it finished.",
  declined: "Your bank or UPI app declined it. Try another way to pay.",
  timed_out: "The payment timed out before it was completed.",
  failed: "The payment didn't go through.",
};

/** Why money went back, in the student's words. */
const REFUND_WORDS: Readonly<Record<RefundBecause, string>> = {
  plan_conflict:
    "You already had a plan running when this payment came through, so it's being refunded in full.",
  duplicate: "This was a second payment for the same purchase, so it's being refunded in full.",
  amount_mismatch: "Something didn't add up with this payment, so it's being refunded in full.",
  account_deleted: "This payment is being refunded in full.",
  owner: "This payment was refunded in full.",
};

const REFUND_TIMING = "Refunds reach your bank or UPI account in 5–7 working days.";

interface PaymentProgressProps {
  pending: PendingPayment | null;
  /** The latest the server said about the pending payment. */
  status: OrderStatus | null;
  outcome: PurchaseOutcome | null;
  onReopen: () => void;
  onCancel: () => void;
  onDismiss: () => void;
}

/**
 * A payment under way on the payment page, and how it ended.
 *
 * The student pays in their browser; this says what to do there and what the
 * server has seen, and updates itself as soon as the payment is confirmed.
 * Plain text and buttons, not a box: it is news about the screen, not content
 * on it.
 */
export function PaymentProgress({
  pending,
  status,
  outcome,
  onReopen,
  onCancel,
  onDismiss,
}: PaymentProgressProps) {
  if (pending) {
    const failed = status?.state === "failed" ? status.failureCode : null;
    const linkWorks = Date.now() < pending.expiresAt;
    return (
      <section aria-live="polite" className="mt-5 text-center">
        <p className="flex items-center justify-center gap-2 font-semibold">
          {failed ? null : <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {failed ? "That attempt didn't go through." : "Finish paying in your browser"}
        </p>
        <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
          {failed
            ? `${FAILURE_WORDS[failed]} You haven't been charged for it.`
            : `${pending.name}. This updates by itself the moment your payment is confirmed.`}
        </p>
        <div className="mt-4 flex flex-col items-center gap-2">
          {linkWorks && (
            <button
              type="button"
              onClick={onReopen}
              className="flex min-h-11 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background tap"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              {failed ? "Try again" : "Open the payment page again"}
            </button>
          )}
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 px-4 text-sm font-semibold text-muted-foreground tap"
          >
            {failed ? "Not now" : "I changed my mind"}
          </button>
        </div>
      </section>
    );
  }

  if (!outcome) return null;
  const done = outcome.status;
  return (
    <section aria-live="polite" className="mt-5 text-center">
      {outcome.kind === "paid" ? (
        <>
          <p className="flex items-center justify-center gap-2 font-semibold">
            <CheckCircle2 className="h-5 w-5 text-success" aria-hidden />
            Payment confirmed
          </p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            {paidWords(done)} A receipt is on its way to your email.
          </p>
        </>
      ) : outcome.kind === "refunded" ? (
        <>
          <p className="font-semibold">Your payment is being refunded</p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            {done.refundedBecause ? REFUND_WORDS[done.refundedBecause] : REFUND_WORDS.owner}{" "}
            {REFUND_TIMING}
          </p>
        </>
      ) : (
        <>
          <p className="font-semibold">The payment link expired</p>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            {done.failureCode ? `${FAILURE_WORDS[done.failureCode]} ` : ""}Nothing was charged.
            Start again whenever you're ready.
          </p>
        </>
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="mt-3 min-h-11 px-4 text-sm font-semibold text-muted-foreground tap"
      >
        OK
      </button>
    </section>
  );
}

function paidWords(status: OrderStatus): string {
  const amount = rupees(status.amount);
  if (status.swapsAdded !== null) {
    return `${status.swapsAdded} swaps added for ${amount}. They never expire.`;
  }
  return status.validUntil !== null
    ? `You're on ${status.name} until ${formatResetDay(status.validUntil)} (${amount}).`
    : `${status.name} is yours (${amount}).`;
}
