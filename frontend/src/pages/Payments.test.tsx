import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import Payments from "./Payments";

const history = vi.fn();
const sendReceipt = vi.fn();
const toast = vi.fn();

vi.mock("@/services", () => ({
  paymentService: {
    history: (...args: unknown[]) => history(...args),
    sendReceipt: (...args: unknown[]) => sendReceipt(...args),
  },
}));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast }) }));

const PAID = {
  orderId: "o-paid",
  name: "Crush",
  state: "paid",
  amount: 4900,
  currency: "INR",
  createdAt: Date.parse("2026-12-01T10:00:00Z"),
  paidAt: Date.parse("2026-12-01T10:01:00Z"),
  paymentId: "pay_Abc123",
  refund: null,
};
const REFUNDED = {
  ...PAID,
  orderId: "o-twice",
  state: "refunded",
  paymentId: "pay_Twice456",
  refund: { status: "processed", amount: 4900, currency: "INR", createdAt: 1, processedAt: 2 },
};

function open() {
  render(
    <MemoryRouter>
      <Payments />
    </MemoryRouter>,
  );
}

describe("Settings → Payments", () => {
  it("lists each payment with its id, and where a refund has got to", async () => {
    history.mockResolvedValue([PAID, REFUNDED]);
    open();
    expect(await screen.findByText("pay_Abc123")).toBeInTheDocument();
    expect(screen.getAllByText("₹49")).toHaveLength(2);
    expect(screen.getByText(/Refund sent/)).toBeInTheDocument();
    // A receipt only for what went through.
    expect(screen.getAllByRole("button", { name: "Email my receipt" })).toHaveLength(1);
  });

  it("emails a receipt again", async () => {
    history.mockResolvedValue([PAID]);
    sendReceipt.mockResolvedValue(undefined);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Email my receipt" }));
    await waitFor(() => expect(sendReceipt).toHaveBeenCalledWith("o-paid"));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Receipt sent" }));
  });

  it("reports a problem with the payment already named", async () => {
    history.mockResolvedValue([PAID]);
    open();
    const link = await screen.findByRole("link", { name: /Report a problem/ });
    expect(link.getAttribute("href")).toContain("pay_Abc123");
  });

  it("says when there's nothing yet", async () => {
    history.mockResolvedValue([]);
    open();
    expect(await screen.findByText("No payments yet.")).toBeInTheDocument();
  });
});
