import { describe, expect, it } from "vitest";
import { presenceFromEvent } from "./duo";

describe("presenceFromEvent", () => {
  it("keeps a game the app knows", () => {
    expect(
      presenceFromEvent({ state: "in_activity", room: "games", activity: "book_cricket" }),
    ).toEqual({ state: "in_activity", room: "games", activity: "book_cricket" });
  });

  it("reads an unknown or missing game as none", () => {
    expect(presenceFromEvent({ state: "in_activity", room: "games", activity: "chess" }).activity).toBeNull();
    expect(presenceFromEvent({ state: "online", room: null }).activity).toBeNull();
  });
});
