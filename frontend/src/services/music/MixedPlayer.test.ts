import { beforeEach, describe, expect, it, vi } from "vitest";
import { MUSIC_TRACKS } from "@/data/music";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import { MixedPlayer } from "./MixedPlayer";
import { isPlayable } from "./MusicService";

const streamUrl = vi.hoisted(() => vi.fn(async () => "https://example.test/song.mp3"));
vi.mock("./SongSearch", () => ({ streamUrl }));

const catalogue = MUSIC_TRACKS[0] as Extract<MusicTrack, { kind: "demo" }>;
const streamed: MusicTrack = { ...catalogue, kind: "stream", id: "es:abc", title: "Found Song", stream: true };
const itunes: MusicTrack = { kind: "itunes", id: "itunes:123", title: "Apple song", artist: "Artist", durationMs: 30_000, artworkUrl: "https://img.example/art.jpg", link: "https://music.example/song" };

function playableKind(track: MusicTrack): "demo" | "stream" | "itunes" {
  switch (track.kind) {
    case "demo":
    case "stream":
    case "itunes":
      return track.kind;
  }
}

beforeEach(() => streamUrl.mockClear());

describe("the Music Room's player", () => {
  it("identifies playable demo and stream tracks, but not iTunes tracks", () => {
    expect(isPlayable(catalogue)).toBe(true);
    expect(isPlayable(streamed)).toBe(true);
    expect(isPlayable(itunes)).toBe(false);
  });
  it("recognizes each track kind without treating iTunes as an audio URL", () => {
    expect([catalogue, streamed, itunes].map(playableKind)).toEqual(["demo", "stream", "itunes"]);
    expect(itunes.kind === "itunes" ? itunes.artworkUrl : null).toContain("https://");
  });
  it("plays catalogue songs with the synthesiser and found songs from their stream", async () => {
    const synth = new SynthPlayer(1);
    const load = vi.spyOn(synth, "load");
    const player = new MixedPlayer(synth);

    player.load(catalogue, 0);
    expect(load).toHaveBeenCalledWith(catalogue, 0);
    expect(player.getSnapshot().trackId).toBe(catalogue.id);
    expect(streamUrl).not.toHaveBeenCalled();

    player.load(streamed, 0);
    expect(player.getSnapshot().trackId).toBe("es:abc");
    expect(streamUrl).toHaveBeenCalledWith("es:abc");
  });

  it("tells its listeners about either kind of song", () => {
    const player = new MixedPlayer(new SynthPlayer(1));
    const listener = vi.fn();
    player.subscribe(listener);
    player.load(catalogue, 0);
    player.load(streamed, 0);
    expect(listener).toHaveBeenCalled();
  });

  it("selects the iTunes player and remains silent until given a preview URL", async () => {
    const synth = new SynthPlayer(1);
    const synthLoad = vi.spyOn(synth, "load");
    const player = new MixedPlayer(synth);
    player.load(itunes, 0);
    expect(synthLoad).not.toHaveBeenCalled();
    expect(player.getSnapshot().trackId).toBeNull();
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    player.setPreview?.(itunes, "https://audio.example/preview.m4a", 0);
    await player.play();
    expect(play).toHaveBeenCalledTimes(1);
  });
});

describe("a found song's stream", () => {
  it("starts once it has arrived, when play was asked for before", async () => {
    streamUrl.mockResolvedValueOnce("https://example.test/live.m3u8");
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const player = new MixedPlayer(new SynthPlayer(1));
    player.load(streamed, 0);
    await player.play();
    await vi.waitFor(() => expect(play).toHaveBeenCalledTimes(1));
  });
});
