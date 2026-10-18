/**
 * Opening Razorpay's hosted Checkout.
 *
 * Razorpay's script is loaded from their CDN the first time it is needed, so
 * students who never open the Plan screen never download it. Everything that
 * decides money — the order, the amount, and whether the payment counts — comes
 * from our own server; this only shows Razorpay's sheet and reports what it
 * said.
 */
import type { Checkout, CheckoutResult } from "./PaymentService";

const SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/** Razorpay's answer to a completed payment, as checkout.js reports it. */
interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_signature: string;
  razorpay_order_id?: string;
  razorpay_subscription_id?: string;
}

interface RazorpayFailure {
  error?: { description?: string; reason?: string };
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", handler: (response: RazorpayFailure) => void): void;
}

type RazorpayConstructor = new (options: Record<string, unknown>) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

export class CheckoutDismissed extends Error {
  constructor() {
    super("Payment cancelled.");
    this.name = "CheckoutDismissed";
  }
}

export class CheckoutUnavailable extends Error {
  constructor() {
    super("Couldn't reach the payment screen. Check your connection and try again.");
    this.name = "CheckoutUnavailable";
  }
}

let loading: Promise<RazorpayConstructor> | null = null;

function loadScript(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  // One load, shared by every caller: tapping twice must not inject twice.
  loading ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new CheckoutUnavailable());
    };
    script.onerror = () => {
      loading = null;
      reject(new CheckoutUnavailable());
    };
    document.head.appendChild(script);
  });
  return loading;
}

export interface CheckoutIdentity {
  name?: string;
  email?: string;
}

/**
 * Shows Razorpay's sheet for `checkout` and resolves with what it returned.
 *
 * Rejects with `CheckoutDismissed` when the student closes it, and with
 * `CheckoutUnavailable` when the script cannot load. A resolved value is not a
 * paid plan: the server has to verify it.
 */
export async function openCheckout(
  checkout: Checkout,
  identity: CheckoutIdentity = {},
): Promise<CheckoutResult> {
  const Razorpay = await loadScript();

  return new Promise<CheckoutResult>((resolve, reject) => {
    let settled = false;
    const settle = (run: () => void) => {
      if (settled) return;
      settled = true;
      run();
    };

    const instance = new Razorpay({
      key: checkout.keyId,
      amount: checkout.amount,
      currency: checkout.currency,
      name: "Campus Crush",
      description: checkout.name,
      ...(checkout.orderId ? { order_id: checkout.orderId } : {}),
      ...(checkout.subscriptionId ? { subscription_id: checkout.subscriptionId } : {}),
      prefill: { name: identity.name ?? "", email: identity.email ?? "" },
      theme: { color: "#e11d48" },
      handler: (response: RazorpaySuccess) =>
        settle(() =>
          resolve({
            paymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
            orderId: response.razorpay_order_id ?? checkout.orderId ?? undefined,
            subscriptionId:
              response.razorpay_subscription_id ?? checkout.subscriptionId ?? undefined,
          }),
        ),
      modal: {
        // Closing the sheet is a choice, not a failure: the screen goes back to
        // the plans rather than showing an error.
        ondismiss: () => settle(() => reject(new CheckoutDismissed())),
      },
    });

    instance.on("payment.failed", (response) =>
      settle(() =>
        reject(
          new Error(
            response.error?.description ?? "That payment didn't go through. Nothing was charged.",
          ),
        ),
      ),
    );

    instance.open();
  });
}
