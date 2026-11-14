import { afterEach, describe, expect, it, vi } from "vitest";
import { CheckoutDismissed, CheckoutFailed, openCheckout } from "./razorpayCheckout";
import type { Checkout } from "./PaymentService";

const CHECKOUT: Checkout = {
  keyId: "rzp_test_key",
  simulated: false,
  orderId: "order_1",
  subscriptionId: null,
  amount: 4900,
  currency: "INR",
  packId: null,
  planId: "crush_weekly",
  name: "Crush",
};

type Options = {
  handler: (response: { razorpay_payment_id: string; razorpay_signature: string; razorpay_order_id?: string }) => void;
  modal: { ondismiss: () => void };
};

/** Razorpay's checkout.js, played by the test: it records what the app asked for. */
function fakeRazorpay() {
  const sheet: { options?: Options; failed?: (response: { error?: { description?: string } }) => void } = {};
  window.Razorpay = class {
    constructor(options: Record<string, unknown>) {
      sheet.options = options as unknown as Options;
    }
    open() {}
    on(_event: "payment.failed", handler: (response: { error?: { description?: string } }) => void) {
      sheet.failed = handler;
    }
  };
  return {
    fail: (description: string) => sheet.failed?.({ error: { description } }),
    pay: (paymentId: string) =>
      sheet.options?.handler({ razorpay_payment_id: paymentId, razorpay_signature: "sig", razorpay_order_id: "order_1" }),
    close: () => sheet.options?.modal.ondismiss(),
  };
}

const opened = async (razorpay: ReturnType<typeof fakeRazorpay>) => {
  const result = openCheckout(CHECKOUT);
  await Promise.resolve(); // let it construct the sheet
  return { result, razorpay };
};

describe("Razorpay Checkout", () => {
  afterEach(() => {
    delete window.Razorpay;
  });

  it("hands back a payment made after a refused one in the same sheet", async () => {
    // Razorpay keeps the sheet open after a refusal and offers "Retry payment".
    // The retry is the payment the student made, and it must reach the server.
    const { result, razorpay } = await opened(fakeRazorpay());
    razorpay.fail("Declined by the bank");
    razorpay.pay("pay_second_try");
    await expect(result).resolves.toMatchObject({ paymentId: "pay_second_try", orderId: "order_1" });
  });

  it("explains the refusal when the student gives up after it", async () => {
    const { result, razorpay } = await opened(fakeRazorpay());
    razorpay.fail("Declined by the bank");
    razorpay.close();
    await expect(result).rejects.toEqual(new CheckoutFailed("Declined by the bank"));
  });

  it("treats closing an untouched sheet as a choice, not an error", async () => {
    const { result, razorpay } = await opened(fakeRazorpay());
    razorpay.close();
    await expect(result).rejects.toBeInstanceOf(CheckoutDismissed);
  });

  it("uses the local simulator without loading Razorpay", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const result = await openCheckout({ ...CHECKOUT, simulated: true });
    expect(result).toMatchObject({ orderId: "order_1", signature: "local-simulation" });
    expect(result.paymentId).toMatch(/^pay_local_/);
    expect(window.Razorpay).toBeUndefined();
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("leaves the plan unchanged when local simulation is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    await expect(openCheckout({ ...CHECKOUT, simulated: true })).rejects.toBeInstanceOf(
      CheckoutDismissed,
    );
  });
});
