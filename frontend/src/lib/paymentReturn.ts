/**
 * Why a payment came back unpaid, from the code in the server's redirect
 * (`/plan?payment=failed&reason=<code>`, from the Android app's checkout).
 *
 * The words are the app's own. The redirect is a URL anyone can write and
 * send, so text taken from it would let any link speak on our page with our
 * voice ("Your account is locked, call ...") — SEC-029. An unknown code reads
 * as the generic sentence.
 */
const FAILURES = new Map<string, string>([
  ["cancelled", "The payment was cancelled."],
  ["declined", "Your bank declined the payment. Try another way to pay."],
  [
    "unconfirmed",
    "We couldn't confirm the payment yet. If money left your account, what you bought arrives here shortly.",
  ],
  ["unrecognised", "That payment isn't one we recognise."],
]);

export const PAYMENT_FAILED = "That payment didn't go through.";

export function paymentFailure(code: string | null): string {
  return (code !== null && FAILURES.get(code)) || PAYMENT_FAILED;
}
