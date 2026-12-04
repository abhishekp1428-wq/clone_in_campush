import { afterEach, describe, expect, it, vi } from "vitest";
import { APK_PATH, allowedIosDistributionUrl, apkIsPublished } from "./appDownload";

describe("iOS distribution links", () => {
  it("accepts canonical App Store and TestFlight links", () => {
    expect(allowedIosDistributionUrl("https://apps.apple.com/us/app/campus-crush/id1234567890"))
      .toBe("https://apps.apple.com/us/app/campus-crush/id1234567890");
    expect(allowedIosDistributionUrl("https://testflight.apple.com/join/AbCdEfGh"))
      .toBe("https://testflight.apple.com/join/AbCdEfGh");
  });

  it("keeps the iOS app in Coming Soon state for missing or untrusted links", () => {
    expect(allowedIosDistributionUrl(undefined)).toBeNull();
    expect(allowedIosDistributionUrl("https://example.com/app" )).toBeNull();
    expect(allowedIosDistributionUrl("http://apps.apple.com/us/app/name/id1234567890")).toBeNull();
    expect(allowedIosDistributionUrl("https://apps.apple.com/us/app/name")).toBeNull();
  });
});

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
