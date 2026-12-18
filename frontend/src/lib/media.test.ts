import { describe, expect, it } from "vitest";
import { MUSIC_TRACKS } from "@/data/music";
import type { QueueItem } from "@/types";
import { formatProgress, trackOf } from "./media";

const base = { id: "queue-1", addedBy: null, addedAt: 0 };

describe("trackOf", () => {
  it("maps iTunes metadata without adding audio URL fields", () => {
    const item: QueueItem = { ...base, trackId: "itunes:123", itunes: { id: "123", title: "Song", artist: "Artist", durationMs: 30_000, artworkUrl: "https://img.example/cover", link: "https://music.example/song" } };
    expect(trackOf(item)).toEqual({ kind: "itunes", ...item.itunes, id: item.trackId });
  });

  it("maps demo queue items through the catalogue", () => {
    const demo = MUSIC_TRACKS.find((track) => track.kind === "demo");
    expect(demo).toBeDefined();
    expect(trackOf({ ...base, trackId: demo!.id })).toBe(demo);
  });

  it("maps stream queue metadata as a stream track", () => {
    const track = trackOf({ ...base, trackId: "es:abc", stream: { title: "Stream", artist: "Artist", durationMs: 20_000 } });
    expect(track?.kind).toBe("stream");
    expect(track).toMatchObject({ id: "es:abc", title: "Stream", artist: "Artist", durationMs: 20_000 });
  });
});

describe("iTunes progress display", () => {
  it("formats elapsed and capped duration", () => {
    expect(formatProgress(22_000, 30_000)).toBe("0:22 / 0:30");
    expect(formatProgress(0, 30_000)).toBe("0:00 / 0:30");
  });
});
