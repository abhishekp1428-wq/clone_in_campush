/**
 * Whether this page is running inside the native iOS or Android app, or an
 * in-app browser such as Instagram's, rather than in a browser of its own.
 * Such a window can't install anything, so the website's download sheet asks
 * for Chrome or Safari instead.
 */
export function inWebView(): boolean {
  // Android marks every WebView's user agent with "; wv)"; Chrome never does.
  return isNativeApp() || /; wv\)/.test(navigator.userAgent);
}

/** Running inside the Campus Crush iOS or Android app, rather than a browser. */
export function isNativeApp(): boolean {
  const capacitor = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  // Capacitor injects its native bridge into the remote page. The shell also
  // appends this marker to its user agent, so it remains identifiable if a
  // remote WebView does not expose that bridge.
  return capacitor?.isNativePlatform?.() === true || /(?:^|\s)CampusCrush\/\d+(?:\s|$)/.test(navigator.userAgent);
}

/** The web app added to a home screen, running in its own window. */
export function isInstalledWebApp(): boolean {
  const iosHomeScreen = (navigator as { standalone?: boolean }).standalone === true;
  return iosHomeScreen || window.matchMedia("(display-mode: standalone)").matches;
}

export type Device = "android" | "iphone" | "computer";

export function whichDevice(): Device {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android";
  // iPadOS reports itself as a Mac; the touch screen gives it away.
  const iPad = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return /iPhone|iPad|iPod/.test(ua) || iPad ? "iphone" : "computer";
}

/**
 * The app itself, on a phone: the iOS or Android app, or the web app on a home screen.
 * A computer doesn't count even when the web app is installed on it, because
 * Campus Crush is a phone product and desktop browsers can install anything.
 */
export function isInstalledApp(): boolean {
  return isNativeApp() || (isInstalledWebApp() && whichDevice() !== "computer");
}

/**
 * Whether this window may run the app. Everywhere else it's the website: no
 * sign-in, no accounts, a way to install. `import.meta.env.DEV` is false in every
 * production build, so the door developers use (`npm run dev`) doesn't exist on
 * a deployed site at all.
 *
 * This decides what the interface offers. It isn't a security boundary: the API
 * can't tell an installed web app from a browser tab, and it enforces its own
 * rules either way.
 */
export function canRunApp(): boolean {
  return import.meta.env.DEV || isInstalledApp();
}

/**
 * Whether this app sells plans and swaps. Apple requires its own in-app
 * purchase for anything digital sold in an App Store app, and doesn't allow
 * pointing to another way to pay, so the iOS app shows the plans and sells
 * nothing. Students pay in the Android app or the iPhone web app.
 */
export function canPurchaseHere(): boolean {
  return !(isNativeApp() && whichDevice() === "iphone");
}

/**
 * Opens our payment page outside the app, in the phone's browser.
 *
 * Inside the Android app, any host but the app's own opens in the browser
 * (Capacitor's rule), and the payment page has its own host for exactly that.
 * In a browser (local development), it opens in a new tab.
 */
export function openOutside(url: string): void {
  if (isNativeApp()) {
    window.location.href = url;
    return;
  }
  const opened = window.open(url, "_blank");
  if (opened) opened.opener = null;
  else window.location.assign(url);
}
