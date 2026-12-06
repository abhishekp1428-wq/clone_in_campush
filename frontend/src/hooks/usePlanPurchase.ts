import { useCallback, useEffect, useRef, useState } from "react";
import { describeError, isApiError } from "@/services/api";
import { paymentService } from "@/services";
import type { Checkout, OrderStatus, Subscription } from "@/services/payments/PaymentService";
import { opensFromBrowser } from "@/lib/appVersion";
import { openOutside } from "@/lib/platform";
import { useSignedInUser } from "@/state/useApp";
import type { PlanId } from "@/types";

/** How often the app asks about an order while its page is open. */
const POLL_MS = 3000;
/** Where a payment in progress is remembered, in case the app is closed meanwhile. */
const PENDING_KEY = "cc.pendingPayment";
/** How long after its link expires a remembered payment is still asked about. */
const REMEMBER_MS = 24 * 60 * 60 * 1000;

/** A payment the student is making on the payment page, in their browser. */
export interface PendingPayment {
  /** The account that started it: another account on the same phone never sees it. */
  owner: string;
  orderId: string;
  payUrl: string;
  /** Epoch ms: the link stops working then. */
  expiresAt: number;
  name: string;
  /** What was bought: a plan or a pack, by id. */
  planId: string | null;
  packId: string | null;
}

/** How a payment ended, for the screen to say once. */
export type PurchaseOutcome =
  | { kind: "paid"; status: OrderStatus }
  | { kind: "failed"; status: OrderStatus }
  | { kind: "expired"; status: OrderStatus }
  | { kind: "refunded"; status: OrderStatus };

function remembered(owner: string): PendingPayment | null {
  let pending: Partial<PendingPayment> | null = null;
  try {
    const raw = window.localStorage.getItem(PENDING_KEY);
    if (raw === null) return null;
    pending = JSON.parse(raw) as Partial<PendingPayment>;
  } catch {
    // Unreadable or blocked: dropped below.
  }
  if (
    pending &&
    typeof pending.orderId === "string" &&
    typeof pending.expiresAt === "number" &&
    Date.now() < pending.expiresAt + REMEMBER_MS
  ) {
    // Another account's, on a shared phone: kept for them, never shown here.
    return pending.owner === owner ? (pending as PendingPayment) : null;
  }
  remember(null);
  return null;
}

function remember(pending: PendingPayment | null): void {
  try {
    if (pending) window.localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
    else window.localStorage.removeItem(PENDING_KEY);
  } catch {
    // Storage full or blocked: the payment still works, it just isn't resumed.
  }
}

function toPending(checkout: Checkout, owner: string): PendingPayment {
  return {
    owner,
    orderId: checkout.orderId,
    payUrl: checkout.payUrl,
    expiresAt: checkout.expiresAt,
    name: checkout.name,
    planId: checkout.planId,
    packId: checkout.packId,
  };
}

/**
 * The payment page's link as this app opens it. An app the page can bring back
 * (Android 1.8 and newer) marks it, after the key in the fragment, which never
 * reaches a server; the page then offers "Open Campus Crush" when it's done.
 */
function payLink(payUrl: string): string {
  if (!opensFromBrowser()) return payUrl;
  return `${payUrl}${payUrl.includes("#") ? "&" : "#"}app=android`;
}

/**
 * Buying a plan or a pack of swaps.
 *
 * The app never takes the payment. It asks the server for an order, opens our
 * payment page in the phone's browser, and then only watches the order: every
 * few seconds while the app is on screen, and at once when the student comes
 * back to it. The server decides; nothing here grants anything.
 *
 * The payment is remembered across the app being closed (Android may close a
 * WebView left in the background while the student pays in the browser), so
 * coming back to the app picks it up again: for the account that started it,
 * and only while the server still knows the order as theirs.
 */
export function usePlanPurchase(onChanged?: () => void) {
  const owner = useSignedInUser().id;
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [pending, setPending] = useState<PendingPayment | null>(() => remembered(owner));
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [outcome, setOutcome] = useState<PurchaseOutcome | null>(null);
  /** What is being set up: a plan id or a pack id, while the order is made. */
  const [starting, setStarting] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const alive = useRef(true);
  const changed = useRef(onChanged);
  changed.current = onChanged;

  const readPlan = useCallback((signal?: AbortSignal) => {
    paymentService
      .current(signal)
      .then((current) => {
        if (!signal?.aborted && alive.current) setSubscription(current);
      })
      .catch(() => undefined); // the plans still show; buying reports its own errors
  }, []);

  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    readPlan(controller.signal);
    return () => {
      alive.current = false;
      controller.abort();
    };
  }, [readPlan]);

  const settle = useCallback(
    (next: OrderStatus) => {
      setStatus(next);
      const done =
        next.state === "paid" ||
        next.state === "refunded" ||
        next.state === "expired";
      if (!done) return;
      remember(null);
      setPending(null);
      setOutcome({ kind: next.state, status: next } as PurchaseOutcome);
      if (next.state === "paid") {
        readPlan();
        changed.current?.();
      }
    },
    [readPlan],
  );

  /** Stops waiting. The order is left to expire; nothing was charged for it. */
  const cancel = useCallback(() => {
    remember(null);
    setPending(null);
    setStatus(null);
  }, []);

  // Watching the order while a payment is in progress.
  const orderId = pending?.orderId ?? null;
  useEffect(() => {
    if (orderId === null) return;
    let stopped = false;
    let controller: AbortController | null = null;
    const ask = () => {
      if (stopped || document.visibilityState !== "visible") return;
      controller?.abort();
      controller = new AbortController();
      paymentService
        .orderStatus(orderId, controller.signal)
        .then((next) => {
          if (!stopped && alive.current) settle(next);
        })
        .catch((error: unknown) => {
          // Not this account's order (or gone): nothing to wait for. Anything
          // else (no signal, a busy server) is asked again shortly.
          if (!stopped && alive.current && isApiError(error) && error.status === 404) cancel();
        });
    };
    ask();
    const timer = window.setInterval(ask, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      stopped = true;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [orderId, settle, cancel]);

  const start = useCallback(
    async (itemId: string, open: (idempotencyKey: string) => Promise<Checkout>) => {
      if (starting !== null) return;
      setProblem(null);
      setOutcome(null);
      setStatus(null);
      setStarting(itemId);
      try {
        // One key per tap: a retry after a dropped connection is the same order.
        const checkout = await open(crypto.randomUUID());
        if (!alive.current) return;
        const next = toPending(checkout, owner);
        remember(next);
        setPending(next);
        openOutside(payLink(next.payUrl));
      } catch (error) {
        if (alive.current) setProblem(describeError(error));
      } finally {
        if (alive.current) setStarting(null);
      }
    },
    [starting, owner],
  );

  const buy = useCallback(
    (planId: PlanId) => start(planId, (key) => paymentService.startCheckout(planId, key)),
    [start],
  );
  const buySwaps = useCallback(
    (packId: string) => start(packId, (key) => paymentService.startPackCheckout(packId, key)),
    [start],
  );

  /** Opens the payment page again (it was closed, or a payment failed and the link still works). */
  const reopen = useCallback(() => {
    if (pending && Date.now() < pending.expiresAt) openOutside(payLink(pending.payUrl));
  }, [pending]);

  const dismiss = useCallback(() => setOutcome(null), []);

  return {
    subscription,
    pending,
    status,
    outcome,
    starting,
    busy: starting !== null || pending !== null,
    problem,
    buy,
    buySwaps,
    reopen,
    cancel,
    dismiss,
  };
}
