import { afterEach, describe, expect, it, vi } from "vitest";
import type { components } from "@/services/api/schema.gen";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import { HttpRoomsService, toPlayback } from "./HttpRoomsService";
import { wholeMs } from "./RoomsService";

const DUO = "0b7c2d1e-9f8a-4c6b-8d5e-3a2b1c0d9e8f";
const ITEM = "7d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

type MediaStateDto = components["schemas"]["MediaStateOut"];

function state(overrides: Partial<MediaStateDto> = {}): MediaStateDto {
  return {
    media: "music",
    itemId: ITEM,
    movieId: null,
    playing: false,
    positionMs: 0,
    effectiveAt: "2026-10-06T10:00:00Z",
    version: 3,
    updatedBy: null,
    serverTime: "2026-10-06T10:00:00Z",
    ...overrides,
  };
}

describe("HttpRoomsService", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("places the shared position on this device's clock, whatever its own time says", () => {
    // The server says it started 20 s ago (by its clock); this device's clock is
    // an hour off, which doesn't matter.
    const received = Date.parse("2026-10-06T11:00:00Z");
    const playback = toPlayback(
      state({
        playing: true,
        positionMs: 10_000,
        effectiveAt: "2026-10-06T10:00:00Z",
        serverTime: "2026-10-06T10:00:20Z",
        updatedBy: "them",
      }),
      received,
    );
    expect(playback).toEqual({
      playing: true,
      positionMs: 10_000,
      at: received - 20_000,
      version: 3,
      by: "them",
    });
  });

  it("reads the rooms as the student sees them", async () => {
    stubApi({
      [`GET /v1/duos/${DUO}/rooms`]: () =>
        jsonResponse(200, {
          invitations: [
            {
              id: "inv-1",
              from: "them",
              room: "music",
              activity: null,
              status: "pending",
              createdAt: "2026-10-06T09:00:00Z",
              respondedAt: null,
              expiresAt: "2026-10-07T09:00:00Z",
            },
          ],
          queue: [
            {
              id: ITEM,
              trackId: "trk-midnight-drive",
              addedBy: null,
              addedAt: "2026-10-06T09:00:00Z",
              track: { title: "Midnight Drive", artist: "Lumen Park", durationMs: 168_000 },
            },
          ],
          trackReactions: [
            { trackId: "trk-midnight-drive", from: "them", emoji: "🔥", at: "2026-10-06T09:30:00Z" },
          ],
          sceneReactions: [],
          media: { music: state(), movie: state({ media: "movie", itemId: null, version: 1 }) },
        }),
    });
    const rooms = await new HttpRoomsService().rooms(DUO);
    expect(rooms.invitations[0]).toMatchObject({ from: "them", status: "pending", activity: null });
    expect(rooms.queue[0]).toMatchObject({ trackId: "trk-midnight-drive", addedBy: null });
    expect(rooms.trackReactions[0]).toMatchObject({ from: "them", emoji: "🔥" });
    expect(rooms.media.music).toMatchObject({ itemId: ITEM, playback: { version: 3, playing: false } });
    expect(rooms.media.movie.movieId).toBeNull();
  });

  it("sends commands and invitations, and says when they invited you first", async () => {
    const fetchMock = stubApi({
      [`POST /v1/duos/${DUO}/media/music/commands`]: () =>
        jsonResponse(200, { music: state({ playing: true, version: 4 }), movie: state({ media: "movie" }) }),
      [`POST /v1/duos/${DUO}/invitations`]: () => problemResponse(409, "invitation_waiting"),
    });
    const service = new HttpRoomsService();
    const after = await service.command(DUO, "music", { action: "play", positionMs: 5000 });
    expect(after.music.playback).toMatchObject({ playing: true, version: 4 });
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({ action: "play", positionMs: 5000 });
    await expect(service.invite(DUO, "games", "this_or_that")).rejects.toMatchObject({
      status: 409,
      code: "invitation_waiting",
    });
    expect(sentBody(fetchMock.mock.calls[1]?.[1])).toEqual({ room: "games", activity: "this_or_that" });
  });

  it("sends positions in whole milliseconds (a player's clock gives fractions)", () => {
    expect(wholeMs({ action: "pause", positionMs: 9123.456 })).toEqual({ action: "pause", positionMs: 9123 });
    expect(wholeMs({ action: "seek", positionMs: 0.6 })).toEqual({ action: "seek", positionMs: 1 });
    expect(wholeMs({ action: "play" })).toEqual({ action: "play" });
    expect(wholeMs({ action: "next", fromItemId: "q1" })).toEqual({ action: "next", fromItemId: "q1" });
  });
});
