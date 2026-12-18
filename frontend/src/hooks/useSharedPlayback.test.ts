import { describe, expect, it, vi } from "vitest";
import { follow } from "./useSharedPlayback";
import type { SharedPlayback } from "@/types";
import { sendITunesNextOnce } from "@/lib/playback";

const shared: SharedPlayback = { playing: true, positionMs: 5000, at: Date.now() - 1000, version: 1, by: "them" };

describe("shared playback sync", () => {
  it("computes the target from position and elapsed time", () => {
    const seek = vi.fn();
    const player = { getSnapshot: () => ({ trackId: "item" , playing: true }), position: () => 6000, play: vi.fn(), pause: vi.fn(), seek };
    follow(player, "item", 30_000, shared, true, vi.fn(), 300);
    expect(seek).not.toHaveBeenCalled();
  });

  it("does not seek under 300 ms and corrects drift over 300 ms", () => {
    const seek = vi.fn();
    const player = { getSnapshot: () => ({ trackId: "item", playing: true }), position: () => 5750, play: vi.fn(), pause: vi.fn(), seek };
    follow(player, "item", 30_000, shared, true, vi.fn(), 300);
    expect(seek).not.toHaveBeenCalled();
    player.position = () => 5650;
    follow(player, "item", 30_000, shared, true, vi.fn(), 300);
    expect(seek).toHaveBeenCalledTimes(1);
    expect(seek.mock.calls[0]?.[0]).toBeGreaterThan(5900);
  });

  it("sends iTunes next once per item with fromItemId", () => {
    const command = vi.fn();
    const itemId = "itunes-next-item-once";
    expect(sendITunesNextOnce(itemId, () => command({ action: "next", fromItemId: itemId }))).toBe(true);
    expect(sendITunesNextOnce(itemId, () => command({ action: "next", fromItemId: itemId }))).toBe(false);
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith({ action: "next", fromItemId: itemId });
  });
});
