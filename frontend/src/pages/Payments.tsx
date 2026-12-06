import { ArrowLeft, Mail, ReceiptText } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ROUTES } from "@/app/routes";
import { EmptyState, PageError, Skeleton } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/use-toast";
import { CONTACT_EMAIL } from "@/config/legal";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { rupees } from "@/lib/money";
import { paymentService } from "@/services";
import { describeError } from "@/services/api";
import type { PaymentRecord } from "@/services/payments/PaymentService";

const STATE_WORDS: Readonly<Record<PaymentRecord["state"], string>> = {
  paid: "Paid",
  refunded: "Refunded",
  pending: "Waiting",
  failed: "Didn't go through",
  expired: "Not paid",
};

function refundWords(record: PaymentRecord): string | null {
  if (!record.refund) return null;
  switch (record.refund.status) {
    case "processed":
      return "Refund sent. It reaches your bank or UPI account in 5–7 working days.";
    case "failed":
      return "The refund couldn't be sent. Write to us and we'll sort it out.";
    default:
      return "Refund on its way.";
  }
}

const when = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** A problem with a payment, written to us with what we need to find it. */
function problemLink(record: PaymentRecord): string {
  const subject = `Payment problem ${record.paymentId ?? record.orderId}`;
  const body = `What happened:\n\n\nPayment: ${record.paymentId ?? "—"}\nOrder: ${record.orderId}\n`;
  return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Settings → Payments: everything the student has paid for, from the server.
 *
 * Each payment shows Razorpay's payment id, which is what a bank or support
 * asks for, a way to get the receipt emailed again, and a way to report a
 * problem with that payment already named.
 */
export default function Payments() {
  const back = useBackNavigation(ROUTES.settings);
  const { toast } = useToast();
  const [records, setRecords] = useState<PaymentRecord[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sending, setSending] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setProblem(null);
    paymentService
      .history(controller.signal)
      .then(setRecords)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setProblem(describeError(error));
      });
    return () => controller.abort();
  }, [attempt]);

  const sendReceipt = useCallback(
    async (orderId: string) => {
      setSending(orderId);
      try {
        await paymentService.sendReceipt(orderId);
        toast({ title: "Receipt sent", description: "Check your email in a minute." });
      } catch (error) {
        toast({ title: "Couldn't send it", description: describeError(error) });
      } finally {
        setSending(null);
      }
    },
    [toast],
  );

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
        <h1 className="font-title text-lg">Payments</h1>
      </div>

      <div className="mx-auto max-w-md px-4 py-5">
        {problem ? (
          <PageError message={problem} onRetry={() => setAttempt((n) => n + 1)} />
        ) : records === null ? (
          <div className="space-y-3" role="status" aria-label="Loading payments">
            {[0, 1, 2].map((row) => (
              <Skeleton key={row} className="h-20 w-full rounded-2xl" />
            ))}
          </div>
        ) : records.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="No payments yet."
            body="When you buy a plan or swaps, it shows here with its receipt."
          />
        ) : (
          <ul className="divide-y divide-border">
            {records.map((record) => {
              const refund = refundWords(record);
              return (
                <li key={`${record.orderId}-${record.paymentId ?? ""}`} className="py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold">{record.name}</p>
                    <p className="font-semibold tabular-nums">{rupees(record.amount)}</p>
                  </div>
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {STATE_WORDS[record.state]} · {when(record.paidAt ?? record.createdAt)}
                  </p>
                  {record.paymentId && (
                    <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                      {record.paymentId}
                    </p>
                  )}
                  {refund && <p className="mt-1.5 text-sm">{refund}</p>}
                  <div className="mt-2 flex flex-wrap gap-x-4">
                    {record.state === "paid" && (
                      <button
                        type="button"
                        onClick={() => void sendReceipt(record.orderId)}
                        disabled={sending !== null}
                        className="min-h-11 text-sm font-semibold text-primary-ink disabled:opacity-50 tap"
                      >
                        {sending === record.orderId ? "Sending…" : "Email my receipt"}
                      </button>
                    )}
                    <a
                      href={problemLink(record)}
                      className="flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground tap"
                    >
                      <Mail className="h-4 w-4" aria-hidden /> Report a problem
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-6 text-xs text-muted-foreground">
          Paid but your plan didn't start? It usually appears within a minute; if it hasn't after
          20 minutes, report it here and include the payment id.
        </p>
      </div>
    </div>
  );
}
