import { afterEach, describe, expect, it, vi } from "vitest";
import { APK_PATH, apkIsPublished } from "./appDownload";

function answer(status: number, contentType: string) {
  return vi.fn().mockResolvedValue(new Response(null, { status, headers: { "Content-Type": contentType } }));
}

describe("apkIsPublished", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is true when the APK is served as an APK", async () => {
    const fetch = answer(200, "application/vnd.android.package-archive");
    vi.stubGlobal("fetch", fetch);
    expect(await apkIsPublished()).toBe(true);
    expect(fetch).toHaveBeenCalledWith(APK_PATH, expect.objectContaining({ method: "HEAD" }));
  });

  it("is false when nothing has been published", async () => {
    vi.stubGlobal("fetch", answer(404, "text/plain"));
    expect(await apkIsPublished()).toBe(false);
  });

  it("is false when a fallback answers with the web app's own page", async () => {
    vi.stubGlobal("fetch", answer(200, "text/html; charset=utf-8"));
    expect(await apkIsPublished()).toBe(false);
  });

  it("is false when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await apkIsPublished()).toBe(false);
  });
});
