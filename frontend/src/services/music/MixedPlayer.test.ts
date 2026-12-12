import { beforeEach, describe, expect, it, vi } from "vitest";
import { MUSIC_TRACKS } from "@/data/music";
import { SynthPlayer } from "@/services/audio/SynthPlayer";
import type { MusicTrack } from "@/types";
import { MixedPlayer } from "./MixedPlayer";

const streamUrl = vi.hoisted(() => vi.fn(async () => "https://example.test/song.mp3"));
vi.mock("./SongSearch", () => ({ streamUrl }));

const catalogue = MUSIC_TRACKS[0] as MusicTrack;
const streamed: MusicTrack = { ...catalogue, id: "es:abc", title: "Found Song", stream: true };

beforeEach(() => streamUrl.mockClear());

describe("the Music Room's player", () => {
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
