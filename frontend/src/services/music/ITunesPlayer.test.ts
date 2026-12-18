import { afterEach, describe, expect, it, vi } from "vitest";
import type { MusicTrack } from "@/types";
import { ITunesPlayer } from "./ITunesPlayer";

const track: Extract<MusicTrack, { kind: "itunes" }> = {
  kind: "itunes", id: "itunes:123", title: "Song", artist: "Artist", durationMs: 30_000,
  artworkUrl: "https://img.example/art.jpg", link: "https://music.example/song",
};

describe("ITunesPlayer", () => {
  afterEach(() => vi.restoreAllMocks());

  it("plays the supplied URL and pauses/stops the audio element", async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const player = new ITunesPlayer();
    player.setPreview(track, "https://audio.example/preview.m4a");
    await player.play();
    expect(play).toHaveBeenCalledTimes(1);
    expect(document.querySelector("audio")).toBeNull();
    player.pause();
    expect(pause).toHaveBeenCalled();
    player.stop();
    expect(player.getSnapshot().trackId).toBeNull();
  });
});
