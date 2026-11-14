import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SwapPacks } from "./SwapPacks";

const swapPacks = vi.fn();

vi.mock("@/services", () => ({
  paymentService: {
    swapPacks: (...args: unknown[]) => swapPacks(...args),
  },
}));

vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

const PACKS = [
  { id: "swaps_5", name: "5 swaps", swaps: 5, pricePaise: 1900, currency: "INR" },
  { id: "swaps_10", name: "10 swaps", swaps: 10, pricePaise: 3500, currency: "INR" },
  { id: "swaps_20", name: "20 swaps", swaps: 20, pricePaise: 5900, currency: "INR" },
];

describe("add-on swaps", () => {
  it("shows what each pack gives and what it costs", async () => {
    swapPacks.mockResolvedValue(PACKS);
    render(<SwapPacks onBuy={vi.fn()} busy={false} busyLabel="Working…" />);

    await waitFor(() => expect(screen.getByText("5 swaps")).toBeInTheDocument());
    // Priced above a plan's per-swap rate on purpose: an add-on is the
    // convenient option, never the cheap one.
    expect(screen.getByText("₹19")).toBeInTheDocument();
    expect(screen.getByText("₹35")).toBeInTheDocument();
    expect(screen.getByText("₹59")).toBeInTheDocument();
    expect(screen.getByText(/never expire/)).toBeInTheDocument();
  });

  it("buys the pack that was tapped", async () => {
    swapPacks.mockResolvedValue(PACKS);
    const onBuy = vi.fn().mockResolvedValue(true);
    render(<SwapPacks onBuy={onBuy} busy={false} busyLabel="Working…" />);

    await waitFor(() => expect(screen.getByText("20 swaps")).toBeInTheDocument());
    fireEvent.click(screen.getByText("20 swaps"));
    await waitFor(() => expect(onBuy).toHaveBeenCalledWith("swaps_20"));
  });

  it("shows nothing at all when the server offers no packs", async () => {
    swapPacks.mockResolvedValue([]);
    const { container } = render(<SwapPacks onBuy={vi.fn()} busy={false} busyLabel="Working…" />);
    await waitFor(() => expect(swapPacks).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
