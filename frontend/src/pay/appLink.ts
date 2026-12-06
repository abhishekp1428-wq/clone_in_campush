/** The Android app's package: the link below opens this app and no other. */
export const ANDROID_PACKAGE = "com.campuscrush.app";

/**
 * A link that brings the Android app (1.8 and newer) back to the front from the
 * payment page, in Chrome.
 *
 * Chrome only lets a page open an app that declares a browsable entry; the app
 * has one for `campuscrush://open` (AndroidManifest.xml). Naming the package
 * means no other app that claims the same address can answer it. The link
 * carries nothing, and the app reads nothing from it: it only comes to the
 * front, and it has already updated (it watches the order). If the app isn't
 * there, Chrome opens the website instead.
 */
export function androidAppLink(page: { protocol: string; host: string }): string {
  const site = `${page.protocol}//${page.host.replace(/^pay\./, "")}/`;
  return (
    `intent://open#Intent;scheme=campuscrush;package=${ANDROID_PACKAGE};` +
    `S.browser_fallback_url=${encodeURIComponent(site)};end`
  );
}
