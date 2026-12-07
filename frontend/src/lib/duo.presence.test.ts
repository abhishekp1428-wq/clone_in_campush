import { describe, expect, it } from "vitest";
import { herePresence, presenceFromEvent } from "./duo";

describe("herePresence", () => {
  it("says they're here, live, when they're online", () => {
    expect(herePresence({ state: "online", room: null, activity: null }, "Kavya")).toEqual({
      line: "Kavya's here now",
      live: true,
    });
  });

  it("names the game, or else the room, they're in", () => {
    expect(herePresence({ state: "in_activity", room: "games", activity: "book_cricket" }, "Kavya")).toEqual({
      line: "Kavya's in Book Cricket",
      live: true,
    });
    expect(herePresence({ state: "in_activity", room: "music", activity: null }, "Kavya").line).toBe(
      "Kavya's in the Music Room",
    );
  });

  it("says they're picking a game while they look through the games", () => {
    expect(herePresence({ state: "in_activity", room: "games", activity: null }, "Kavya")).toEqual({
      line: "Kavya's picking a game",
      live: true,
    });
  });

  it("is quiet when they're away or gone", () => {
    expect(herePresence({ state: "away", room: null, activity: null }, "Kavya")).toEqual({
      line: "Kavya stepped away",
      live: false,
    });
    expect(herePresence({ state: "offline", room: null, activity: null }, "Kavya")).toEqual({
      line: "Kavya isn't here right now",
      live: false,
    });
  });

  it("doesn't claim anything while this app reconnects", () => {
    expect(
      herePresence({ state: "online", room: null, activity: null, reconnecting: true }, "Kavya"),
    ).toEqual({ line: "Reconnecting…", live: false });
  });
});

describe("presenceFromEvent", () => {
  it("keeps a game the app knows", () => {
    expect(
      presenceFromEvent({ state: "in_activity", room: "games", activity: "book_cricket" }),
    ).toEqual({ state: "in_activity", room: "games", activity: "book_cricket" });
  });

  it("reads an unknown or missing game as none", () => {
    expect(presenceFromEvent({ state: "in_activity", room: "games", activity: "carrom" }).activity).toBeNull();
    expect(presenceFromEvent({ state: "online", room: null }).activity).toBeNull();
  });
});
