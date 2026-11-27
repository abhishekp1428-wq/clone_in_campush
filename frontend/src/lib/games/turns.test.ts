import { describe, expect, it } from "vitest";
import { formatShortDate } from "@/lib/date";
import type { TurnMove } from "@/types";
import { initialsOf, turnLine } from "./turns";

const NOW = Date.parse("2026-11-21T18:00:00Z");
const move = (by: TurnMove["by"], madeAt: number): TurnMove => ({ by, at: 4, madeAt });

describe("turnLine", () => {
  it.each([
    [null, false, false, [], "", ""],
    ["me", true, false, [], "Your move.", ""],
    ["me", false, false, [move("them", NOW - 4 * 60_000)], "Your move.", "Kavya played 4m ago. They'll see your move next time they're here."],
    ["me", false, false, [], "Your move.", "You go first. Kavya sees your move next time they're here."],
    ["them", false, true, [], "Kavya stepped away.", "The game is saved."],
    ["them", true, false, [], "Kavya's move.", "Kavya is choosing…"],
    ["them", false, false, [move("me", NOW)], "Your move is in.", "Kavya plays theirs whenever they're next here."],
    ["them", false, false, [], "Kavya's move.", "Kavya hasn't played yet. They go first."],
  ] as const)("words turn %s", (turn, live, left, moves, heading, detail) => {
    expect(turnLine({ moves, turn }, { partnerName: "Kavya", live, left, now: NOW })).toEqual({
      heading,
      detail,
    });
  });

  it("says just now and uses a date after seven days", () => {
    expect(
      turnLine(
        { moves: [move("them", NOW)], turn: "me" },
        { partnerName: "Kavya", live: false, left: false, now: NOW },
      ).detail,
    ).toContain("played just now");
    const old = NOW - 8 * 86_400_000;
    expect(
      turnLine(
        { moves: [move("them", old)], turn: "me" },
        { partnerName: "Kavya", live: false, left: false, now: NOW },
      ).detail,
    ).toContain(`played on ${formatShortDate(old)}`);
  });

  it("treats stepped away as away when the viewer is next", () => {
    expect(
      turnLine(
        { moves: [], turn: "me" },
        { partnerName: "Kavya", live: false, left: true, now: NOW },
      ),
    ).toEqual({ heading: "Your move.", detail: "You go first. Kavya sees your move next time they're here." });
  });
});

describe("initialsOf", () => {
  it.each([
    ["Shashank", "Kavya", "S", "K"],
    ["Shashank", "Sana", "Sh", "Sa"],
    ["Shashank", "Shanaya", "You", "S"],
    ["Yash", "Yashika", "You", "Y"],
    ["Al", "A", "You", "A"],
    ["You", "Kavya", "Y", "K"],
    ["You", "Yash", "Yo", "Ya"],
    ["Alice Rao", "Bob Kapoor", "A", "B"],
  ] as const)("uses distinct initials for %s and %s", (mine, theirs, mineInitial, theirInitial) => {
    expect(initialsOf(mine, theirs)).toEqual({ mine: mineInitial, theirs: theirInitial });
  });
});
