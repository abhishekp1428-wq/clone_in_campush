import { describe, expect, it } from "vitest";
import type { DropFourRun, Participant, TurnMove } from "@/types";
import { columnName, dropFourMoment, dropMoveLine } from "./dropFour";

const NOW = Date.parse("2026-11-21T20:00:00Z");

function run(over: Partial<DropFourRun> = {}): DropFourRun {
  return {
    id: "four-1",
    kind: "drop_four",
    status: "inProgress",
    startedBy: "me",
    startedAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ended: false,
    version: 1,
    moment: null,
    columns: Array.from({ length: 7 }, () => []),
    moves: [],
    turn: "me",
    line: null,
    winner: null,
    ...over,
  };
}

function move(by: Participant, at: number): TurnMove {
  return { by, at, madeAt: NOW };
}

describe("Drop Four words", () => {
  it("names a column and its remaining spaces", () => {
    expect(columnName(3, 3)).toBe("Column 4, 3 free");
    expect(columnName(0, 6)).toBe("Column 1, full");
  });

  it("words the move from the viewer's side", () => {
    expect(dropMoveLine(move("them", 3), "Kavya")).toBe("Kavya dropped into column 4.");
    expect(dropMoveLine(move("me", 0), "Kavya")).toBe("You dropped into column 1.");
  });

  it("words a win, a draw, and the unfinished placeholder", () => {
    expect(dropFourMoment(run({ moves: Array.from({ length: 11 }, (_, index) => move(index % 2 ? "me" : "them", index % 7)), winner: "them" }), "Kavya")).toEqual({
      title: "Kavya took it, four in a line",
      detail: "11 discs",
    });
    expect(
      dropFourMoment(
        run({ moves: Array.from({ length: 11 }, (_, index) => move(index % 2 ? "them" : "me", index % 7)), winner: "me" }),
        "Kavya",
      ),
    ).toEqual({
      title: "You took it, four in a line",
      detail: "11 discs",
    });
    expect(dropFourMoment(run({ moves: Array.from({ length: 42 }, (_, index) => move(index % 2 ? "them" : "me", index % 7)), winner: "draw" }), "Kavya")).toEqual({
      title: "A draw, the board full",
      detail: "42 discs",
    });
    expect(dropFourMoment(run(), "Kavya")).toEqual({
      title: "You played Drop Four together.",
      detail: "Played together",
    });
  });
});
