import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/services/api";
import type * as AdminClient from "../adminClient";
import type { AdminPayment, AdminRole, AdminUserSummary } from "../adminClient";
import { Accounts } from "./Accounts";

const service = vi.hoisted(() => ({
  user: vi.fn(),
  payments: vi.fn(),
  refund: vi.fn(),
  studentRecord: vi.fn(),
  grantPlan: vi.fn(),
  revokePlan: vi.fn(),
  actOnUser: vi.fn(),
}));
vi.mock("../adminClient", async (importOriginal) => ({
  ...(await importOriginal<typeof AdminClient>()),
  adminService: service,
}));

const USER: AdminUserSummary = {
  userId: "7f9c2b1e-0d3a-4c5b-9e8f-1a2b3c4d5e6f",
  email: "a.student@mitsgwl.ac.in",
  collegeName: "MITS Gwalior",
  createdAt: "2026-12-01T10:00:00Z",
  humanVerified: true,
  idVerified: true,
  reportsAgainstCount: 0,
  status: "active",
};

const PAID: AdminPayment = {
  orderId: "order-1",
  paymentId: "pay_Rz0000000001",
  name: "Crush",
  amount: 4900,
  currency: "INR",
  state: "paid",
  createdAt: "2026-12-06T09:00:00Z",
  paidAt: "2026-12-06T09:01:00Z",
  refund: null,
  refundReason: null,
  refundNote: null,
  refundError: null,
};

async function openAccount(role: AdminRole) {
  render(<Accounts role={role} />);
  fireEvent.change(screen.getByLabelText("Account id"), { target: { value: USER.userId } });
  fireEvent.click(screen.getByRole("button", { name: "Look up" }));
  await screen.findByText("Crush · ₹49");
}

beforeEach(() => {
  service.user.mockResolvedValue(USER);
  service.payments.mockResolvedValue([PAID]);
});
afterEach(() => vi.clearAllMocks());

describe("an account's payments, in the console", () => {
  it("lets the owner refund a paid payment in full, with a reason for the audit trail", async () => {
    await openAccount("admin");
    expect(service.payments).toHaveBeenCalledWith(USER.userId);
    fireEvent.click(screen.getByRole("button", { name: "Refund ₹49" }));

    // A reason first: it is kept with the refund.
    const confirm = screen.getByRole("button", { name: "Refund in full" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Why (kept in the audit trail)"), {
      target: { value: "Charged twice by the bank" },
    });
    expect(confirm).toBeEnabled();

    service.refund.mockResolvedValue([
      {
        ...PAID,
        state: "refunded",
        refund: {
          amount: 4900,
          currency: "INR",
          status: "requested",
          createdAt: "2026-12-06T10:00:00Z",
          processedAt: null,
        },
        refundReason: "owner",
        refundNote: "Charged twice by the bank",
      },
    ]);
    fireEvent.click(confirm);

    await screen.findByText(/Refund requested \(owner\): Charged twice by the bank/);
    expect(service.refund).toHaveBeenCalledWith("order-1", "Charged twice by the bank");
    expect(screen.queryByRole("button", { name: /^Refund/ })).not.toBeInTheDocument();
  });

  it.each(["support", "moderator"] as const)("shows payments to %s, without a way to refund", async (role) => {
    await openAccount(role);
    expect(screen.getByText(/pay_Rz0000000001/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Refund/ })).not.toBeInTheDocument();
  });

  it("says so when Razorpay didn't take the refund, and keeps the form to try again", async () => {
    await openAccount("admin");
    fireEvent.click(screen.getByRole("button", { name: "Refund ₹49" }));
    fireEvent.change(screen.getByLabelText("Why (kept in the audit trail)"), {
      target: { value: "Asked for it back" },
    });
    service.refund.mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 503,
        code: "refund_not_sent",
        title: "Razorpay didn't take the refund. Nothing changed: try again.",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Refund in full" }));

    await screen.findByText("Not refunded.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Refund in full" })).toBeEnabled());
    expect(screen.getByText("Crush · ₹49")).toBeInTheDocument();
  });
});
