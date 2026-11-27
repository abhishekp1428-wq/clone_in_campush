import { describe, expect, it } from "vitest";
import { tttMoment } from "./ttt";
import { cellName, markLine, TTT_PLACES, tttMoveLine } from "./ttt";
import type { TicTacToeRun } from "@/types";

describe("Tic-tac-toe words", () => {
  it("names all nine places", () => {
    expect(TTT_PLACES).toEqual([
      "the top left corner",
      "the top middle",
      "the top right corner",
      "the middle left",
      "the middle",
      "the middle right",
      "the bottom left corner",
      "the bottom middle",
      "the bottom right corner",
    ]);
  });

  it("names a cell for its row, column, owner, and mark", () => {
    expect(cellName(4, null, "x", "Kavya")).toBe("Row 2, column 2, empty");
    expect(cellName(0, "me", "x", "Kavya")).toBe("Row 1, column 1, your X");
    expect(cellName(2, "them", "x", "Kavya")).toBe("Row 1, column 3, Kavya's O");
  });

  it("says who took a place", () => {
    expect(tttMoveLine({ by: "them", at: 4, madeAt: 0 }, "x", "Kavya")).toBe("Kavya took the middle.");
    expect(tttMoveLine({ by: "me", at: 0, madeAt: 0 }, "x", "Kavya")).toBe("You took the top left corner.");
  });

  it("shows the viewer's mark", () => {
    expect(markLine("x")).toBe("You're X");
    expect(markLine("o")).toBe("You're O");
  });

  it("describes the server's winner, draw, or unfinished run", () => {
    const run = (winner: TicTacToeRun["winner"], mark: TicTacToeRun["mark"] = "x"): TicTacToeRun => ({
      id: "ttt-1",
      kind: "tic_tac_toe",
      status: winner === null ? "inProgress" : "completed",
      startedBy: "me",
      startedAt: 1,
      updatedAt: 1,
      completedAt: winner === null ? null : 2,
      ended: false,
      version: 1,
      moment: null,
      mark,
      board: Array(9).fill(null),
      moves: [],
      turn: winner === null ? "me" : null,
      line: null,
      winner,
    });

    expect(tttMoment(run("me"), "Kavya")).toEqual({
      title: "You took it, three in a line",
      detail: "You played X",
    });
    expect(tttMoment(run("them"), "Kavya")).toEqual({
      title: "Kavya took it, three in a line",
      detail: "You played X",
    });
    expect(tttMoment(run("draw", "o"), "Kavya")).toEqual({
      title: "A draw, every square taken",
      detail: "You played O",
    });
    expect(tttMoment(run(null), "Kavya")).toEqual({
      title: "You played Tic-tac-toe together.",
      detail: "Played together",
    });
  });
});
