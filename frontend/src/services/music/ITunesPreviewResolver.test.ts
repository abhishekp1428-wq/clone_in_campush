import { beforeEach, describe, expect, it, vi } from "vitest";
const getPlayback = vi.hoisted(() => vi.fn());
vi.mock("./SongSearch", () => ({ getPlayback }));
import { clearPreviewResolverCache, resolvePreview, retryPreview } from "./ITunesPreviewResolver";

beforeEach(() => { clearPreviewResolverCache(); getPlayback.mockReset(); });

describe("iTunes preview resolver", () => {
  it("deduplicates and caches one resolution per queue item", async () => {
    getPlayback.mockResolvedValue({ itemId: "item-1", previewUrl: "https://a.test/p.m4a", durationMs: 30_000 });
    await expect(Promise.all([resolvePreview("duo", "item-1"), resolvePreview("duo", "item-1")])).resolves.toEqual([
      { previewUrl: "https://a.test/p.m4a", durationMs: 30_000 }, { previewUrl: "https://a.test/p.m4a", durationMs: 30_000 },
    ]);
    await resolvePreview("duo", "item-1");
    expect(getPlayback).toHaveBeenCalledTimes(1);
  });

  it("ignores stale item responses", async () => {
    getPlayback.mockResolvedValue({ itemId: "other-item", previewUrl: "https://a.test/p.m4a", durationMs: 30_000 });
    await expect(resolvePreview("duo", "item-1")).resolves.toBeNull();
  });

  it("re-resolves for an audio error and stops after two retries", async () => {
    getPlayback.mockResolvedValue({ itemId: "item-1", previewUrl: "https://a.test/p.m4a", durationMs: 30_000 });
    await resolvePreview("duo", "item-1");
    await retryPreview("duo", "item-1");
    await retryPreview("duo", "item-1");
    await retryPreview("duo", "item-1");
    expect(getPlayback).toHaveBeenCalledTimes(3);
  });
});
