import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePlanPurchase } from "./usePlanPurchase";

const startCheckout = vi.fn();
const orderStatus = vi.fn();
const current = vi.fn();
const openOutside = vi.fn();

vi.mock("@/services", () => ({
  paymentService: {
    startCheckout: (...args: unknown[]) => startCheckout(...args),
    startPackCheckout: (...args: unknown[]) => startCheckout(...args),
    orderStatus: (...args: unknown[]) => orderStatus(...args),
    current: (...args: unknown[]) => current(...args),
  },
}));
vi.mock("@/lib/platform", () => ({ openOutside: (url: string) => openOutside(url) }));
// Whether this is an Android app the payment page can open again (1.8 and newer).
let reopenable = false;
vi.mock("@/lib/appVersion", () => ({ opensFromBrowser: () => reopenable }));
// Who is signed in on this phone; a test may switch accounts.
let signedIn = "user-1";
vi.mock("@/state/useApp", () => ({ useSignedInUser: () => ({ id: signedIn }) }));

const CHECKOUT = {
  orderId: "order-1",
  payUrl: "https://pay.example/#t=token",
  expiresAt: Date.now() + 30 * 60_000,
  name: "Crush",
  amount: 4900,
  currency: "INR",
  planId: "crush_weekly",
  packId: null,
};

const status = (state: string, extra: Record<string, unknown> = {}) => ({
  orderId: "order-1",
  state,
  failureCode: null,
  refundedBecause: null,
  name: "Crush",
  planId: "crush_weekly",
  packId: null,
  amount: 4900,
  currency: "INR",
  paidAt: null,
  validUntil: null,
  swapsAdded: null,
  ...extra,
});

beforeEach(() => {
  signedIn = "user-1";
  reopenable = false;
  window.localStorage.clear();
  current.mockResolvedValue({ active: false, planId: null, planName: null, validUntil: null });
  startCheckout.mockResolvedValue(CHECKOUT);
});
afterEach(() => vi.clearAllMocks());

describe("buying on the payment page", () => {
  it("opens the payment page outside the app and waits for the server", async () => {
    orderStatus.mockResolvedValue(status("pending"));
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    expect(openOutside).toHaveBeenCalledWith(CHECKOUT.payUrl);
    expect(result.current.pending?.orderId).toBe("order-1");
    expect(result.current.busy).toBe(true);
    // One key per tap, so a retried request is the same order.
    const [, key] = startCheckout.mock.calls[0] as [string, string];
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    await waitFor(() => expect(orderStatus).toHaveBeenCalledWith("order-1", expect.anything()));
  });

  it("marks the link when the app can be opened from the page, so the page offers a button back", async () => {
    reopenable = true;
    orderStatus.mockResolvedValue(status("pending"));
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    expect(openOutside).toHaveBeenCalledWith("https://pay.example/#t=token&app=android");
    // What's remembered is the server's link; the mark is added each time it opens.
    expect(result.current.pending?.payUrl).toBe(CHECKOUT.payUrl);
    act(() => result.current.reopen());
    expect(openOutside).toHaveBeenLastCalledWith("https://pay.example/#t=token&app=android");
  });

  it("says it's paid, re-reads the plan, and forgets the payment", async () => {
    orderStatus.mockResolvedValue(status("paid", { validUntil: Date.now() + 7 * 86_400_000 }));
    const changed = vi.fn();
    const { result } = renderHook(() => usePlanPurchase(changed));
    await act(() => result.current.buy("crush_weekly"));
    await waitFor(() => expect(result.current.outcome?.kind).toBe("paid"));
    expect(result.current.pending).toBeNull();
    expect(changed).toHaveBeenCalled();
    expect(window.localStorage.getItem("cc.pendingPayment")).toBeNull();
  });

  it("keeps waiting after a failed attempt, with the reason", async () => {
    orderStatus.mockResolvedValue(status("failed", { failureCode: "declined" }));
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    await waitFor(() => expect(result.current.status?.failureCode).toBe("declined"));
    expect(result.current.pending).not.toBeNull();
    act(() => result.current.reopen());
    expect(openOutside).toHaveBeenCalledTimes(2);
  });

  it("picks a payment up again after the app was closed", async () => {
    window.localStorage.setItem("cc.pendingPayment", JSON.stringify({ ...CHECKOUT, owner: "user-1" }));
    orderStatus.mockResolvedValue(status("paid"));
    const { result } = renderHook(() => usePlanPurchase());
    expect(result.current.pending?.orderId).toBe("order-1");
    await waitFor(() => expect(result.current.outcome?.kind).toBe("paid"));
  });

  it("never shows another account's payment on a shared phone, and keeps it for them", async () => {
    orderStatus.mockResolvedValue(status("pending"));
    const first = renderHook(() => usePlanPurchase());
    await act(() => first.result.current.buy("crush_weekly"));
    first.unmount();

    signedIn = "user-2";
    const second = renderHook(() => usePlanPurchase());
    expect(second.result.current.pending).toBeNull();
    expect(second.result.current.busy).toBe(false);
    expect(window.localStorage.getItem("cc.pendingPayment")).toContain("order-1");

    signedIn = "user-1";
    const back = renderHook(() => usePlanPurchase());
    expect(back.result.current.pending?.orderId).toBe("order-1");
  });

  it("stops waiting when the server doesn't know the order as this student's", async () => {
    const { ApiError } = await import("@/services/api");
    window.localStorage.setItem("cc.pendingPayment", JSON.stringify({ ...CHECKOUT, owner: "user-1" }));
    orderStatus.mockRejectedValue(
      new ApiError({ kind: "http", status: 404, code: "payment_order_not_found", title: "Not found." }),
    );
    const { result } = renderHook(() => usePlanPurchase());
    await waitFor(() => expect(result.current.pending).toBeNull());
    expect(result.current.busy).toBe(false);
    expect(window.localStorage.getItem("cc.pendingPayment")).toBeNull();
  });

  it("keeps waiting through no signal", async () => {
    const { ApiError } = await import("@/services/api");
    orderStatus.mockRejectedValue(
      new ApiError({ kind: "network", status: 0, code: "network_error", title: "No signal." }),
    );
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    await waitFor(() => expect(orderStatus).toHaveBeenCalled());
    expect(result.current.pending?.orderId).toBe("order-1");
  });

  it("forgets a payment the student gave up on", async () => {
    orderStatus.mockResolvedValue(status("pending"));
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    act(() => result.current.cancel());
    expect(result.current.pending).toBeNull();
    expect(window.localStorage.getItem("cc.pendingPayment")).toBeNull();
  });

  it("says why when the order can't be made", async () => {
    const { ApiError } = await import("@/services/api");
    startCheckout.mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 409,
        code: "plan_already_active",
        title: "Crush is active until 12 Dec.",
      }),
    );
    const { result } = renderHook(() => usePlanPurchase());
    await act(() => result.current.buy("crush_weekly"));
    expect(result.current.problem).toMatch(/active until/);
    expect(openOutside).not.toHaveBeenCalled();
  });
});
