import { describe, expect, it } from "vitest";
import fixture from "./maze.fixture.json";
import { DIRECTIONS, canMove, openWays, parseWalls, replay, whereText, type Direction } from "./maze";

// One maze the server made (rules/race.py, seed 7), and its shortest path: the app
// reads the server's walls, never makes its own (a backend test holds the two equal).
const walls = parseWalls(fixture.walls, fixture.cols, fixture.rows);
const egg: readonly [number, number] = [fixture.egg[0]!, fixture.egg[1]!];

describe("Egg Race's maze in the app", () => {
  it("reads one hex digit of walls a cell, row by row", () => {
    expect(walls).toHaveLength(fixture.cols * fixture.rows);
    expect(() => parseWalls("zz", 1, 2)).toThrow();
    expect(() => parseWalls("f", 2, 2)).toThrow();
  });

  it("follows the server's walls on both sides of each one", () => {
    for (let y = 0; y < fixture.rows; y += 1) {
      for (let x = 0; x < fixture.cols; x += 1) {
        if (x + 1 < fixture.cols) expect(canMove(walls, fixture.cols, [x, y], "R")).toBe(canMove(walls, fixture.cols, [x + 1, y], "L"));
        if (y + 1 < fixture.rows) expect(canMove(walls, fixture.cols, [x, y], "D")).toBe(canMove(walls, fixture.cols, [x, y + 1], "U"));
      }
    }
    expect(canMove(walls, fixture.cols, [0, 0], "U")).toBe(false);
    expect(canMove(walls, fixture.cols, [0, 0], "L")).toBe(false);
  });

  it("replays the server's solution to the egg", () => {
    expect(replay(walls, fixture.cols, fixture.solution)).toEqual(egg);
  });

  it("replays like the server: a move through a wall ends it", () => {
    expect(replay(walls, fixture.cols, `U${fixture.solution}`)).toBeNull();
    // Twenty walks the server would also stop at the first wall.
    let seed = 1;
    for (let walk = 0; walk < 20; walk += 1) {
      let moves = "";
      for (let i = 0; i < 30; i += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        moves += DIRECTIONS[seed % 4] as Direction;
      }
      const end = replay(walls, fixture.cols, moves);
      let at: [number, number] | null = [0, 0];
      for (const move of moves) {
        if (!at || !canMove(walls, fixture.cols, at, move as Direction)) {
          at = null;
          break;
        }
        at = [at[0] + (move === "R" ? 1 : move === "L" ? -1 : 0), at[1] + (move === "D" ? 1 : move === "U" ? -1 : 0)];
      }
      expect(end).toEqual(at);
    }
  });

  it("says where you are and which ways are open, in words", () => {
    expect(openWays(walls, fixture.cols, [0, 0]).every((way) => way === "down" || way === "right")).toBe(true);
    expect(whereText(walls, fixture.cols, [3, 5])).toMatch(/^Row 6, column 4\. Open: [a-z, ]+\.$/);
  });
});
