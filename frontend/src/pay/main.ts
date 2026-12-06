/**
 * Our payment page, at pay.campuscrush.cc, opened by the app in the phone's
 * browser.
 *
 * Razorpay won't let its checkout run inside an app that isn't on the Play
 * Store, so the app never pays: it opens this page with a one-time link and
 * watches the order until the server says it's paid. This page shows what is
 * being bought, opens Razorpay's checkout, and hands Razorpay's signed answer
 * to the server, which checks it with Razorpay before anything is granted.
 *
 * Deliberately small and without the app's code: plain DOM, text only (never
 * HTML built from data), and three calls to the API.
 *
 * The link's key is in the address's fragment, which browsers never send to a
 * server. It is read once, kept in this tab's sessionStorage (a reload still
 * works), and taken out of the address bar. So is the Android app's mark
 * (`app=android`), which says the app that opened this page can be opened again
 * from it.
 */
import { rupees } from "@/lib/money";
import { androidAppLink } from "./appLink";
import "./pay.css";

type FailureCode = "cancelled" | "declined" | "timed_out" | "failed";

interface PageView {
  state: "ready" | "paid" | "expired" | "refunded";
  name: string;
  amount: number;
  currency: string;
  accountHint: string;
  expiresAt: string;
  checkout: { keyId: string; razorpayOrderId: string; simulated: boolean } | null;
}

interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayFailure {
  error?: { reason?: string; source?: string; code?: string };
}

interface RazorpayInstance {
  open(): void;
  on(event: "payment.failed", handler: (response: RazorpayFailure) => void): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

const CHECKOUT_JS = "https://checkout.razorpay.com/v1/checkout.js";
const TOKEN_KEY = "cc.payLink";
const APP_KEY = "cc.payFromApp";
const FAILURE_WORDS: Readonly<Record<FailureCode, string>> = {
  cancelled: "The payment was cancelled before it finished.",
  declined: "Your bank or UPI app declined it. Try another way to pay.",
  timed_out: "The payment timed out before it was completed.",
  failed: "The payment didn't go through.",
};

const root = document.getElementById("pay") as HTMLElement;

/** The Android app opened this page, and can be opened again from it (its link carried the mark). */
let fromAndroidApp = false;

// --- small DOM helpers (text only) ----------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  options: { className?: string; text?: string } = {},
  children: Node[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  for (const child of children) node.append(child);
  return node;
}

function button(text: string, onClick: () => void, quiet = false): HTMLButtonElement {
  const node = el("button", { className: quiet ? "quiet" : "", text });
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

function show(...nodes: Node[]): void {
  root.replaceChildren(el("p", { className: "brand", text: "Campus Crush" }), ...nodes);
}

/**
 * The way back to the app, which has already updated (it watches the order).
 *
 * The Android app from 1.8 on marks its link, and gets a button that opens it
 * (appLink.ts). Anywhere else the student switches back themselves: an older
 * Android app has no browsable entry, so Chrome would only open the website,
 * and on an iPhone a link would open the website in Safari. On Android, Back
 * from this tab also returns to the app that opened it.
 */
function backToApp(): Node[] {
  if (fromAndroidApp && /Android/i.test(navigator.userAgent)) {
    const open = el("a", { className: "button", text: "Open Campus Crush" });
    open.href = androidAppLink(window.location);
    return [open, el("p", { className: "muted", text: "You can close this page." })];
  }
  return [el("p", { className: "muted", text: "Switch back to Campus Crush. You can close this page." })];
}

function sheet(...nodes: Node[]): HTMLElement {
  return el("section", { className: "sheet" }, nodes);
}

/** News about the payment (confirmed, expired, a problem): plain centred text, not a box. */
function message(title: string, body: string, extra: Node[] = []): void {
  show(
    el("section", { className: "message" }, [
      el("h1", { text: title }),
      el("p", { className: "muted", text: body }),
      ...extra,
    ]),
  );
}

// --- the link and the API -------------------------------------------------------------------------

/** The link's key, and whether the Android app's mark came with it (fromAndroidApp). */
function readLink(): string | null {
  const fragment = window.location.hash.slice(1);
  const found = /(?:^|&)t=([A-Za-z0-9_-]{40,64})(?:&|$)/.exec(fragment);
  if (found?.[1]) {
    fromAndroidApp = /(?:^|&)app=android(?:&|$)/.test(fragment);
    try {
      sessionStorage.setItem(TOKEN_KEY, found[1]);
      if (fromAndroidApp) sessionStorage.setItem(APP_KEY, "android");
      else sessionStorage.removeItem(APP_KEY);
    } catch {
      // Private mode: the page still works, a reload just won't.
    }
    // Out of the address bar, so it isn't shared, bookmarked or screenshotted.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    return found[1];
  }
  try {
    fromAndroidApp = sessionStorage.getItem(APP_KEY) === "android";
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code: string };

async function call<T>(path: string, body: Record<string, unknown>): Promise<Answer<T>> {
  try {
    const response = await fetch(`/v1/payments/handoff/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (response.status === 204) return { ok: true, data: undefined as T };
    const parsed: unknown = await response.json().catch(() => null);
    if (response.ok) return { ok: true, data: parsed as T };
    const code =
      parsed && typeof parsed === "object" && "code" in parsed ? String(parsed.code) : "";
    return { ok: false, status: response.status, code };
  } catch {
    return { ok: false, status: 0, code: "offline" };
  }
}

function failureOf(response: RazorpayFailure): FailureCode {
  const reason = `${response.error?.reason ?? ""} ${response.error?.code ?? ""}`.toLowerCase();
  if (reason.includes("cancel")) return "cancelled";
  if (reason.includes("timeout") || reason.includes("timed_out") || reason.includes("expired")) {
    return "timed_out";
  }
  if (
    (response.error?.source ?? "").toLowerCase() === "bank" ||
    ["declin", "insufficient", "limit", "risk"].some((word) => reason.includes(word))
  ) {
    return "declined";
  }
  return "failed";
}

// --- Razorpay -------------------------------------------------------------------------------------

let loading: Promise<boolean> | null = null;

function loadCheckout(): Promise<boolean> {
  if (window.Razorpay) return Promise.resolve(true);
  loading ??= new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_JS;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => {
      loading = null;
      resolve(false);
    };
    document.head.append(script);
  });
  return loading;
}

// --- the screens ----------------------------------------------------------------------------------

function paid(view: PageView): void {
  message("Payment confirmed", `${view.name} is yours. Campus Crush has already updated.`, backToApp());
}

function stillConfirming(): void {
  message(
    "Your bank is still confirming",
    "You don't need to pay again. Campus Crush updates by itself as soon as the payment is confirmed.",
    backToApp(),
  );
}

function notConfirmedYet(): void {
  message(
    "We couldn't confirm it just now",
    "If you were charged, it shows in Campus Crush within a few minutes. You don't need to pay again.",
    backToApp(),
  );
}

function settled(view: PageView): void {
  if (view.state === "paid") return paid(view);
  if (view.state === "refunded") {
    return message(
      "This payment was refunded",
      "Refunds reach your bank or UPI account in 5–7 working days.",
      backToApp(),
    );
  }
  message(
    "This payment link has expired",
    "Nothing was charged. Go back to Campus Crush and tap Buy again.",
    backToApp(),
  );
}

async function confirm(token: string, paymentId: string, signature: string): Promise<void> {
  show(el("p", { className: "muted", text: "Confirming your payment…" }));
  const answer = await call<PageView>("confirm", { token, paymentId, signature });
  if (answer.ok) return settled(answer.data);
  if (answer.code === "payment_processing") return stillConfirming();
  return notConfirmedYet();
}

function ready(token: string, view: PageView, failure: FailureCode | null = null): void {
  const checkout = view.checkout;
  if (!checkout) return settled(view);
  const until = new Date(view.expiresAt).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const nodes: Node[] = [
    el("h1", { text: view.name }),
    el("p", { className: "amount", text: rupees(view.amount) }),
    el("p", { className: "muted", text: `For your account ${view.accountHint}` }),
  ];
  if (failure) {
    nodes.push(
      el("p", { className: "bad", text: `${FAILURE_WORDS[failure]} You haven't been charged.` }),
    );
  }
  if (checkout.simulated) {
    // Local development only: there is no Razorpay account, so paying is pretended.
    nodes.push(
      el("p", { className: "muted", text: "Local development: no Razorpay, no money moves." }),
      button("Simulate a successful payment", () => {
        void confirm(token, `pay_local_${crypto.randomUUID().slice(0, 12)}`, "local-simulation");
      }),
      button(
        "Simulate a failed payment",
        () => {
          void call("failed", { token, code: "declined" }).then(() => ready(token, view, "declined"));
        },
        true,
      ),
    );
  } else {
    const pay = button(failure ? "Try again" : `Pay ${rupees(view.amount)}`, () => {
      void open(token, view, pay);
    });
    nodes.push(pay);
  }
  show(
    sheet(...nodes),
    el("p", {
      className: "fine",
      text: `Secured by Razorpay: UPI, cards and net banking. This link works until ${until}. Nothing renews by itself.`,
    }),
  );
}

async function open(token: string, view: PageView, pay: HTMLButtonElement): Promise<void> {
  const checkout = view.checkout;
  if (!checkout) return;
  pay.disabled = true;
  pay.textContent = "Opening Razorpay…";
  if (!(await loadCheckout()) || !window.Razorpay) {
    pay.disabled = false;
    pay.textContent = "Try again";
    pay.before(el("p", { className: "bad", text: "Razorpay didn't load. Check your connection." }));
    return;
  }
  let failure: FailureCode | null = null;
  let finished = false;
  const razorpay = new window.Razorpay({
    key: checkout.keyId,
    order_id: checkout.razorpayOrderId,
    name: "Campus Crush",
    description: view.name,
    theme: { color: "#FF3D8B" },
    handler: (response: RazorpaySuccess) => {
      finished = true;
      void confirm(token, response.razorpay_payment_id, response.razorpay_signature);
    },
    modal: {
      confirm_close: true,
      // Closing the sheet after a refusal says why, and offers another go.
      ondismiss: () => {
        if (!finished) ready(token, view, failure);
      },
    },
  });
  razorpay.on("payment.failed", (response) => {
    // Razorpay keeps its sheet open with its own retry; this only notes why,
    // for this page and the app to say.
    failure = failureOf(response);
    void call("failed", { token, code: failure });
  });
  razorpay.open();
  pay.disabled = false;
  pay.textContent = `Pay ${rupees(view.amount)}`;
}

async function start(): Promise<void> {
  // Inside an app, Razorpay must not run: the app should have opened the
  // browser, and this is only a safety net if it didn't.
  if (/; wv\)/.test(navigator.userAgent) || /CampusCrush\/\d+/.test(navigator.userAgent)) {
    return message(
      "Open this in your browser",
      "Payments happen in your phone's browser, not in the app. Go back and tap Buy again.",
    );
  }
  const token = readLink();
  if (!token) {
    return message(
      "This payment link isn't complete",
      "Go back to Campus Crush and tap Buy again.",
      backToApp(),
    );
  }
  const answer = await call<PageView>("view", { token });
  if (!answer.ok) {
    if (answer.status === 404 || answer.status === 422) {
      return message(
        "This payment link isn't valid",
        "It may have been replaced by a newer one. Go back to Campus Crush and tap Buy again.",
        backToApp(),
      );
    }
    return message(
      "We couldn't open your payment",
      answer.status === 429
        ? "Too many tries for now. Wait a minute, then reload this page."
        : "Check your connection, then reload this page.",
      [button("Reload", () => window.location.reload())],
    );
  }
  ready(token, answer.data);
  // Fetched while the student reads, so the sheet opens at once.
  if (answer.data.checkout && !answer.data.checkout.simulated) void loadCheckout();
}

void start();
