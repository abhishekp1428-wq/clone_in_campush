// Egg Race's maze, as the app reads it from the server (rules/race.py). The server
// makes the maze and stores its walls; the app never makes one, so nothing random
// has to agree across languages. The server's replay is the authority: this one
// lets the board refuse a move into a wall at once, and say where you are.

/** A cell's walls, one hex digit: 1 up, 2 right, 4 down, 8 left (as the server stores them). */
export const UP = 1;
export const RIGHT = 2;
export const DOWN = 4;
export const LEFT = 8;

export type Direction = "U" | "R" | "D" | "L";
export const DIRECTIONS: readonly Direction[] = ["U", "R", "D", "L"];

const STEP: Readonly<Record<Direction, readonly [number, number, number]>> = {
  U: [0, -1, UP],
  R: [1, 0, RIGHT],
  D: [0, 1, DOWN],
  L: [-1, 0, LEFT],
};
const WORD: Readonly<Record<Direction, string>> = { U: "up", R: "right", D: "down", L: "left" };

/** The walls, one number a cell, row by row. Anything else than the server's shape is refused. */
export function parseWalls(walls: string, cols: number, rows: number): Uint8Array {
  if (walls.length !== cols * rows || !/^[0-9a-f]+$/.test(walls)) {
    throw new Error("These aren't a maze's walls.");
  }
  return Uint8Array.from(walls, (digit) => Number.parseInt(digit, 16));
}

/** Whether a move from `at` in `direction` goes through no wall. */
export function canMove(walls: Uint8Array, cols: number, at: readonly [number, number], direction: Direction): boolean {
  const cell = walls[at[1] * cols + at[0]];
  return cell !== undefined && (cell & STEP[direction][2]) === 0;
}

/** Where `moves` end from the start, or null if one goes through a wall (as the server replays them). */
export function replay(walls: Uint8Array, cols: number, moves: string): [number, number] | null {
  let at: [number, number] = [0, 0];
  for (const move of moves) {
    const direction = move as Direction;
    if (!(direction in STEP) || !canMove(walls, cols, at, direction)) return null;
    const [dx, dy] = STEP[direction];
    at = [at[0] + dx, at[1] + dy];
  }
  return at;
}

/** The ways out of a cell, in words, for the line beside the canvas. */
export function openWays(walls: Uint8Array, cols: number, at: readonly [number, number]): string[] {
  return DIRECTIONS.filter((direction) => canMove(walls, cols, at, direction)).map((direction) => WORD[direction]);
}

/** "Row 6, column 4. Open: down, right." Counted from one, as people count. */
export function whereText(walls: Uint8Array, cols: number, at: readonly [number, number]): string {
  return `Row ${at[1] + 1}, column ${at[0] + 1}. Open: ${openWays(walls, cols, at).join(", ")}.`;
}
