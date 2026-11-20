import { describe, expect, it } from "vitest";
import { GAME_GROUPS } from "./games";

describe("GAME_GROUPS", () => {
  it("lists Campus Bingo last under Get to know each other", () => {
    const know = GAME_GROUPS.find((group) => group.id === "know");
    expect(know?.title).toBe("Get to know each other");
    expect(know?.kinds.at(-1)).toBe("campus_bingo");
  });
});
