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

/** The student closed the sheet after Razorpay had refused a payment. */
export class CheckoutFailed extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "CheckoutFailed";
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

export interface CheckoutOptions {
  /**
   * Inside a WebView (see `inWebView`), the URL Razorpay posts the signed
   * result to after walking the student to their bank and back. The page then
   * leaves for the bank, so the promise never resolves: the server confirms the
   * payment at that URL and sends the student to their plan page.
   */
  returnTo?: string;
}

/**
 * Shows Razorpay's sheet for `checkout` and resolves with what it returned.
 *
 * A refused payment does not end it. Razorpay keeps the sheet open and offers
 * "Retry payment" right there, so a failure is only remembered: if the student
 * then pays, that payment is what this resolves with. Settling on the first
 * failure would ignore the retry — the student would be charged and the app
 * would never ask the server to grant the plan.
 *
 * Rejects with `CheckoutFailed` when the student gives up after a refusal,
 * `CheckoutDismissed` when they close it without trying, and
 * `CheckoutUnavailable` when the script cannot load. A resolved value is not a
 * paid plan: the server has to verify it.
 */
export async function openCheckout(
  checkout: Checkout,
  identity: CheckoutIdentity = {},
  { returnTo }: CheckoutOptions = {},
): Promise<CheckoutResult> {
  if (checkout.simulated) {
    const paid = window.confirm(
      `Local payment simulation for ${checkout.name} (${checkout.currency} ${(checkout.amount / 100).toFixed(2)}). Choose OK to simulate a successful payment, or Cancel to leave without changing your plan. No Razorpay request or charge will be made.`,
    );
    if (!paid) throw new CheckoutDismissed();
    return {
      paymentId: `pay_local_${crypto.randomUUID()}`,
      signature: "local-simulation",
      ...(checkout.orderId ? { orderId: checkout.orderId } : {}),
      ...(checkout.subscriptionId ? { subscriptionId: checkout.subscriptionId } : {}),
    };
  }

  const Razorpay = await loadScript();

  return new Promise<CheckoutResult>((resolve, reject) => {
    let settled = false;
    let refusal: string | null = null;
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
      ...(returnTo ? { redirect: true, callback_url: returnTo } : {}),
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
        // the plans, explaining a refusal only if there was one.
        ondismiss: () =>
          settle(() =>
            reject(refusal === null ? new CheckoutDismissed() : new CheckoutFailed(refusal)),
          ),
      },
    });

    instance.on("payment.failed", (response) => {
      refusal =
        response.error?.description ?? "That payment didn't go through. Nothing was charged.";
    });

    instance.open();
  });
}
