// The Android app's download, published beside the web app by the deployment
// (deploy/downloads/ on the server, served by Caddy). It is a static file, not
// an API call, so it doesn't go through src/services/api — and it stays a
// standalone module because the landing page imports it, and must not pull in
// the app's service graph.

/** Where the deployment publishes the signed APK. */
export const APK_PATH = "/downloads/campus-crush.apk";

/**
 * An iOS distribution link is intentionally absent until the published app's
 * App Store or TestFlight URL is verified and supplied at build time.
 */
export const IOS_DISTRIBUTION_URL = allowedIosDistributionUrl(
  import.meta.env.VITE_IOS_DISTRIBUTION_URL,
);

export function allowedIosDistributionUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    const appStoreLink =
      url.hostname === "apps.apple.com" && /\/app\/[^/]+\/id\d+\/?$/.test(url.pathname);
    const testFlightLink =
      url.hostname === "testflight.apple.com" && /^\/join\/[A-Za-z0-9]+\/?$/.test(url.pathname);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && (appStoreLink || testFlightLink)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Whether an APK is really there to download. A deployment without one answers
 * 404 — or, behind a server with an SPA fallback, the app's own index.html with
 * a 200 — so only a non-HTML success counts.
 */
export async function apkIsPublished(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(APK_PATH, { method: "HEAD", signal });
    const type = response.headers.get("content-type") ?? "";
    return response.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}
