import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PlanPage from "./Plan";

const current = vi.fn();
const startCheckout = vi.fn();
const app = { plan: "free", refreshQuota: vi.fn(), likeQuota: null as unknown };

vi.mock("@/state/useApp", () => ({ useApp: () => app, useSignedInUser: () => ({ id: "user-1" }) }));
vi.mock("@/services", () => ({
  paymentService: {
    current: (...args: unknown[]) => current(...args),
    startCheckout: (...args: unknown[]) => startCheckout(...args),
    startPackCheckout: vi.fn(),
    orderStatus: vi.fn(),
    swapPacks: vi.fn().mockResolvedValue([]),
  },
}));

function open() {
  render(
    <MemoryRouter>
      <PlanPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  app.plan = "free";
  current.mockResolvedValue({ active: false, planId: null, planName: null, validUntil: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the Plans screen", () => {
  it("puts a Buy button on each paid plan, by its own card", async () => {
    open();
    const crush = await screen.findByRole("button", { name: /Get Crush · ₹49/ });
    const plus = screen.getByRole("button", { name: /Get Crush\+ · ₹99/ });
    expect(crush.closest("section")).toHaveTextContent("Crush");
    expect(plus.closest("section")).toHaveTextContent("Crush+");
    expect(crush.closest("section")).not.toBe(plus.closest("section"));
    expect(crush).toBeEnabled();
  });

  it("shows a running plan's end date, and holds the others until then", async () => {
    app.plan = "crush_weekly";
    current.mockResolvedValue({
      active: true,
      planId: "crush_weekly",
      planName: "Crush",
      validUntil: Date.parse("2026-12-12T10:00:00Z"),
    });
    open();
    expect(await screen.findByText(/Active until/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Get Crush · / })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Available after/ })).toBeDisabled();
  });

  it("sells nothing in the iOS app", async () => {
    vi.stubGlobal("Capacitor", { isNativePlatform: () => true });
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
    );
    open();
    await waitFor(() => expect(current).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /Get Crush/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Plans can't be bought in this app.").length).toBeGreaterThan(0);
  });
});
