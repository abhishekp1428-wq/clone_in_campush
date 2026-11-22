import { describe, expect, it } from "vitest";
import { latestSentInvitation, pendingInvitation } from "@/lib/duo";
import { positionNow } from "@/lib/playback";
import type { Duo, DuoInvitation, QueueItem, SharedPlayback } from "@/types";
import { newDuo } from "./model";
import {
  withCommand,
  withInvitation,
  withMedia,
  withMusicPlayback,
  withQueueItems,
  withSceneReactions,
  withTrackReactions,
} from "./rooms";

const T0 = Date.parse("2026-10-06T10:00:00Z");
const item = (id: string, trackId: string): QueueItem => ({ id, trackId, addedBy: null, addedAt: T0 });
const playback = (changes: Partial<SharedPlayback> = {}): SharedPlayback => ({
  playing: false,
  positionMs: 0,
  at: T0,
  version: 1,
  by: null,
  ...changes,
});

function duoWithQueue(): Duo {
  const duo = newDuo("duo-1", "profile-1", T0);
  return {
    ...duo,
    music: {
      ...duo.music,
      queue: [item("q1", "trk-midnight-drive"), item("q2", "trk-sunset-steps")],
      currentItemId: "q1",
      playback: playback(),
    },
  };
}

describe("shared playback in a Duo", () => {
  it("moves on with the clock while playing, and never past the end", () => {
    const playing = playback({ playing: true, positionMs: 10_000 });
    expect(positionNow(playing, 168_000, T0 + 5_000)).toBe(15_000);
    expect(positionNow(playing, 12_000, T0 + 5_000)).toBe(12_000);
    expect(positionNow(playback({ positionMs: 10_000 }), 168_000, T0 + 5_000)).toBe(10_000);
  });

  it("keeps the newer version only, unless told to take the server's anyway", () => {
    const duo = withMusicPlayback(duoWithQueue(), "q1", playback({ version: 5, playing: true }));
    const stale = withMusicPlayback(duo, "q2", playback({ version: 4 }));
    expect(stale.music.playback.version).toBe(5);
    expect(stale.music.currentItemId).toBe("q1");
    const forced = withMedia(
      duo,
      {
        music: { itemId: "q2", playback: playback({ version: 4 }) },
        movie: { movieId: null, playback: playback({ version: 0 }) },
      },
      { force: true },
    );
    expect([forced.music.currentItemId, forced.music.playback.version]).toEqual(["q2", 4]);
  });

  it("shows the viewer's own command at once, as the next version", () => {
    const duo = duoWithQueue();
    const played = withCommand(duo, "music", { action: "play", positionMs: 30_000 }, T0 + 1_000);
    expect(played.music.playback).toEqual({
      playing: true,
      positionMs: 30_000,
      at: T0 + 1_000,
      version: 2,
      by: "me",
    });
    // The server's copy of it (the same version) changes nothing; a later one replaces it.
    expect(withMusicPlayback(played, "q1", playback({ version: 2, positionMs: 29_990 })).music.playback.positionMs).toBe(30_000);
    expect(withMusicPlayback(played, "q1", playback({ version: 3 })).music.playback.version).toBe(3);

    const next = withCommand(played, "music", { action: "next", fromItemId: "q1" }, T0 + 2_000);
    expect([next.music.currentItemId, next.music.playback.positionMs]).toEqual(["q2", 0]);
    // A "next" for a song that has already moved on changes nothing.
    expect(withCommand(next, "music", { action: "next", fromItemId: "q1" }, T0 + 3_000)).toBe(next);
    // The end of the queue: back to the first song, paused.
    const end = withCommand(next, "music", { action: "next", fromItemId: "q2" }, T0 + 4_000);
    expect([end.music.currentItemId, end.music.playback.playing]).toEqual(["q1", false]);
  });
});

describe("invitations, newest first", () => {
  const invitation = (id: string, overrides: Partial<DuoInvitation> = {}): DuoInvitation => ({
    id,
    from: "me",
    room: "music",
    activity: null,
    createdAt: T0,
    status: "sent",
    respondedAt: null,
    expiresAt: T0 + 86_400_000,
    ...overrides,
  });

  it("follows the latest one sent, not the first one ever", () => {
    // The first invitation in a Duo worked; from the second on, the sender saw no
    // "Waiting…", no "joined you" and no Go, because the oldest one was picked.
    const first = withInvitation(duoWithQueue(), invitation("old", { status: "accepted" }));
    const second = withInvitation(first, invitation("new", { room: "movie", createdAt: T0 + 60_000 }));
    expect(latestSentInvitation(second)?.id).toBe("new");
  });

  it("offers the newest invitation still waiting for an answer", () => {
    const first = withInvitation(duoWithQueue(), invitation("old", { from: "them", status: "pending" }));
    const second = withInvitation(
      first,
      invitation("new", { from: "them", status: "pending", room: "movie", createdAt: T0 + 60_000 }),
    );
    expect(pendingInvitation(second, T0 + 120_000)?.id).toBe("new");
  });
});

describe("room items in a Duo", () => {
  it("adds each queue item once and keeps invitations current", () => {
    const duo = duoWithQueue();
    const added = withQueueItems(duo, [item("q2", "trk-sunset-steps"), item("q3", "trk-chai-2am")]);
    expect(added.music.queue.map((entry) => entry.id)).toEqual(["q1", "q2", "q3"]);
    const invitation: DuoInvitation = {
      id: "inv-1",
      from: "me",
      room: "music",
      activity: null,
      createdAt: T0,
      status: "sent",
      respondedAt: null,
      expiresAt: T0 + 86_400_000,
    };
    const sent = withInvitation(duo, invitation);
    const seen = withInvitation(sent, { ...invitation, status: "pending" });
    expect(seen.invitations).toEqual([{ ...invitation, status: "pending" }]);
  });

  it("words a song both loved, and a scene both reacted to, once each", () => {
    const duo = duoWithQueue();
    const reactions = [
      { trackId: "trk-midnight-drive", from: "me" as const, emoji: "♥" as const, at: T0 },
      { trackId: "trk-midnight-drive", from: "them" as const, emoji: "🔥" as const, at: T0 },
    ];
    const moment = { id: "moment-song", createdAt: T0 };
    const loved = withTrackReactions(duo, "trk-midnight-drive", reactions, moment);
    expect(loved.moments).toEqual([expect.objectContaining({ id: "moment-song", type: "song_loved", runId: "song:trk-midnight-drive" })]);
    expect(loved.moments[0]?.title).toBe("You both loved Midnight Drive.");
    expect(withTrackReactions(loved, "trk-midnight-drive", reactions, moment).moments).toHaveLength(1);

    const scene = withSceneReactions(
      duo,
      "mov-lab-four",
      [
        { movieId: "mov-lab-four", from: "me", reaction: "good", at: T0 },
        { movieId: "mov-lab-four", from: "them", reaction: "talk", at: T0 },
      ],
      { id: "moment-scene", createdAt: T0 },
    );
    expect(scene.moments[0]).toMatchObject({ type: "movie_night", runId: "scene:mov-lab-four" });
    expect(scene.starter?.context).toContain("You both reacted to");
  });
});
