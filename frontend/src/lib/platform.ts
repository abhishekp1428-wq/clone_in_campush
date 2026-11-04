/**
 * Whether this page is running inside a WebView — the Android app, or an
 * in-app browser such as Instagram's — rather than in a browser of its own.
 *
 * It matters for payments: Razorpay Checkout can't keep a bank's page on screen
 * inside a WebView, and fails netbanking and card checks there outright. Such
 * pages have to send the student to the bank and back instead (see
 * `openCheckout`'s `returnTo`).
 */
export function inWebView(): boolean {
  // Android marks every WebView's user agent with "; wv)"; Chrome never does.
  return isNativeApp() || /; wv\)/.test(navigator.userAgent);
}

/** Running inside the Campus Crush Android app, rather than any browser. */
export function isNativeApp(): boolean {
  const capacitor = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return capacitor?.isNativePlatform?.() === true;
}
