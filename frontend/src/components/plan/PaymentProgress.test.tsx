import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PendingPayment, PurchaseOutcome } from "@/hooks/usePlanPurchase";
import type { OrderStatus } from "@/services/payments/PaymentService";
import { PaymentProgress } from "./PaymentProgress";

const PENDING: PendingPayment = {
  owner: "user-1",
  orderId: "o1",
  payUrl: "https://pay.example/#t=x",
  expiresAt: Date.now() + 60_000,
  name: "Crush",
  planId: "crush_weekly",
  packId: null,
};

const status = (extra: Partial<OrderStatus>): OrderStatus => ({
  orderId: "o1",
  state: "paid",
  failureCode: null,
  refundedBecause: null,
  name: "Crush",
  planId: "crush_weekly",
  packId: null,
  amount: 4900,
  currency: "INR",
  paidAt: Date.now(),
  validUntil: null,
  swapsAdded: null,
  ...extra,
});

function show(props: { pending?: PendingPayment | null; status?: OrderStatus | null; outcome?: PurchaseOutcome | null }) {
  const handlers = { onReopen: vi.fn(), onCancel: vi.fn(), onDismiss: vi.fn() };
  render(
    <PaymentProgress
      pending={props.pending ?? null}
      status={props.status ?? null}
      outcome={props.outcome ?? null}
      {...handlers}
    />,
  );
  return handlers;
}

describe("a payment under way", () => {
  it("sends the student to their browser, and lets them go back or give up", () => {
    const handlers = show({ pending: PENDING });
    expect(screen.getByText("Finish paying in your browser")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Open the payment page again/ }));
    expect(handlers.onReopen).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "I changed my mind" }));
    expect(handlers.onCancel).toHaveBeenCalled();
  });

  it("says why an attempt failed, that nothing was charged, and offers another go", () => {
    show({ pending: PENDING, status: status({ state: "failed", failureCode: "declined" }) });
    expect(screen.getByText(/declined it/)).toBeInTheDocument();
    expect(screen.getByText(/haven't been charged/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Try again/ })).toBeInTheDocument();
  });

  it("doesn't offer an expired link", () => {
    show({ pending: { ...PENDING, expiresAt: Date.now() - 1 } });
    expect(screen.queryByRole("button", { name: /payment page again/ })).not.toBeInTheDocument();
  });
});

describe("how it ended", () => {
  it("confirms a pack with how many swaps it added", () => {
    show({ outcome: { kind: "paid", status: status({ swapsAdded: 5, amount: 1900 }) } });
    expect(screen.getByText("Payment confirmed")).toBeInTheDocument();
    expect(screen.getByText(/5 swaps added for ₹19/)).toBeInTheDocument();
  });

  it("explains a refund for a plan that was already running", () => {
    show({
      outcome: {
        kind: "refunded",
        status: status({ state: "refunded", refundedBecause: "plan_conflict" }),
      },
    });
    expect(screen.getByText(/already had a plan running/)).toBeInTheDocument();
    expect(screen.getByText(/5–7 working days/)).toBeInTheDocument();
  });

  it("says an expired link charged nothing", () => {
    show({ outcome: { kind: "expired", status: status({ state: "expired" }) } });
    expect(screen.getByText("The payment link expired")).toBeInTheDocument();
    expect(screen.getByText(/Nothing was charged/)).toBeInTheDocument();
  });
});
