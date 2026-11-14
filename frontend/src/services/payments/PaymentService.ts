import type { PlanId } from "@/types";

/** What Checkout needs to open, all of it decided by the server. */
export interface Checkout {
  /** Razorpay's publishable key id. Never the secret. */
  keyId: string;
  /** Local development only: use the explicit simulator instead of Razorpay. */
  simulated: boolean;
  /** The order Razorpay created, for a one-off period. */
  orderId: string | null;
  /** The Razorpay subscription, for a recurring plan. */
  subscriptionId: string | null;
  /** In paise, as the plan row has it. */
  amount: number;
  currency: string;
  /** One of the two, matching what was asked for. */
  planId: string | null;
  packId: string | null;
  name: string;
}

/** Extra swaps, bought on top of whatever plan a student is on. */
export interface SwapPack {
  id: string;
  name: string;
  swaps: number;
  pricePaise: number;
  currency: string;
}

/** What Checkout hands back, for the server to verify. */
export interface CheckoutResult {
  paymentId: string;
  signature: string;
  orderId?: string;
  subscriptionId?: string;
}

/** The student's paid plan as the server sees it. */
export interface Subscription {
  active: boolean;
  planId: string | null;
  planName: string | null;
  status: string | null;
  validUntil: number | null;
  cancelAtPeriodEnd: boolean;
}

/**
 * Buying and holding a paid plan.
 *
 * Nothing here decides whether the student has paid. The browser opens
 * Checkout and hands what it gets back to the server, which verifies the
 * signature against the order it created and grants the entitlement itself —
 * so a tampered response buys nothing.
 */
export interface PaymentService {
  /** Asks the server to create the order or subscription Checkout opens against. */
  startCheckout(planId: PlanId, idempotencyKey?: string): Promise<Checkout>;
  /** The same, for a pack of add-on swaps rather than a plan. */
  startPackCheckout(packId: string, idempotencyKey?: string): Promise<Checkout>;
  /** Hands Checkout's answer to the server; resolves with the plan now held. */
  confirm(result: CheckoutResult): Promise<Subscription>;
  current(signal?: AbortSignal): Promise<Subscription>;
  /** The packs on offer. */
  swapPacks(signal?: AbortSignal): Promise<SwapPack[]>;
}
