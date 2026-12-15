import { beforeEach, describe, expect, it, vi } from "vitest";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/services/api", () => ({ api: { get } }));

import { HttpCampusService } from "./HttpCampusService";

describe("HttpCampusService playback route", () => {
  beforeEach(() => get.mockReset());

  it("requests the Campus music playback endpoint", async () => {
    get.mockResolvedValue({ source: "itunes", previewUrl: "https://audio.example/preview.m4a" });

    await new HttpCampusService().playback("post-123");

    expect(get).toHaveBeenCalledWith("/v1/campus/music/post-123/playback", { retries: 0 });
  });
});
