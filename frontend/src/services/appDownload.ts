// The Android app's download, published beside the web app by the deployment
// (deploy/downloads/ on the server, served by Caddy). It is a static file, not
// an API call, so it doesn't go through src/services/api — and it stays a
// standalone module because the landing page imports it, and must not pull in
// the app's service graph.

/** Where the deployment publishes the signed APK. */
export const APK_PATH = "/downloads/campus-crush.apk";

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
