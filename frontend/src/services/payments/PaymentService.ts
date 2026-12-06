import type { PlanId } from "@/types";

/**
 * An order and the one-time link to pay for it.
 *
 * Paying never happens in the app: Razorpay won't let its checkout run inside
 * an app that isn't on the Play Store. The app opens `payUrl`, our own payment
 * page, in the phone's browser, and watches the order (`orderStatus`) until it
 * is paid or fails. The link stops working at `expiresAt`.
 */
export interface Checkout {
  orderId: string;
  payUrl: string;
  /** Epoch ms. */
  expiresAt: number;
  name: string;
  /** In paise, as the server priced it. */
  amount: number;
  currency: string;
  /** One of the two, matching what was asked for. */
  planId: string | null;
  packId: string | null;
}

/** Why an attempt to pay didn't go through (the app words each). */
export type FailureCode = "cancelled" | "declined" | "timed_out" | "failed";
/** Why money went back. */
export type RefundBecause =
  | "owner"
  | "duplicate"
  | "plan_conflict"
  | "account_deleted"
  | "amount_mismatch";
export type OrderState = "pending" | "paid" | "failed" | "expired" | "refunded";

/** Where an order stands, as the server says. */
export interface OrderStatus {
  orderId: string;
  state: OrderState;
  failureCode: FailureCode | null;
  refundedBecause: RefundBecause | null;
  name: string;
  planId: string | null;
  packId: string | null;
  amount: number;
  currency: string;
  /** Epoch ms. */
  paidAt: number | null;
  /** A paid plan: when it ends (epoch ms). */
  validUntil: number | null;
  /** A paid pack: how many swaps it added. */
  swapsAdded: number | null;
}

export interface Refund {
  status: "pending" | "requested" | "processed" | "failed";
  amount: number;
  currency: string;
  createdAt: number;
  processedAt: number | null;
}

/** One payment in the student's history. */
export interface PaymentRecord {
  orderId: string;
  name: string;
  state: OrderState;
  amount: number;
  currency: string;
  createdAt: number;
  paidAt: number | null;
  /** Razorpay's id for the payment, what support and the bank ask for. */
  paymentId: string | null;
  refund: Refund | null;
}

/** Extra swaps, bought on top of whatever plan a student is on. */
export interface SwapPack {
  id: string;
  name: string;
  swaps: number;
  pricePaise: number;
  currency: string;
}

/** The paid plan the student holds now. One period, bought once: nothing renews. */
export interface Subscription {
  active: boolean;
  planId: string | null;
  planName: string | null;
  /** Epoch ms. */
  validUntil: number | null;
}

/**
 * Buying plans and swaps. Every price and every answer is the server's.
 *
 * Failures are ApiErrors: `plan_already_active` / `payments_not_open` (409),
 * `invalid_plan` / `invalid_pack` (422), `payment_provider_unavailable` (503),
 * `rate_limited` (429).
 */
export interface PaymentService {
  /** `idempotencyKey`: one per tap of Buy, so a retried request is the same order. */
  startCheckout(planId: PlanId, idempotencyKey: string): Promise<Checkout>;
  startPackCheckout(packId: string, idempotencyKey: string): Promise<Checkout>;
  orderStatus(orderId: string, signal?: AbortSignal): Promise<OrderStatus>;
  history(signal?: AbortSignal): Promise<PaymentRecord[]>;
  /** Emails a paid order's receipt again. */
  sendReceipt(orderId: string): Promise<void>;
  current(signal?: AbortSignal): Promise<Subscription>;
  swapPacks(signal?: AbortSignal): Promise<SwapPack[]>;
}
