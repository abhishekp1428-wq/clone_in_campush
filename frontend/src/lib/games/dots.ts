import type { MomentText } from "@/lib/activities";
import { turnLine } from "@/lib/games/turns";
import type { DotsAndBoxesRun, DotsMove, Participant } from "@/types";

const BOX_SIDE = 4;
const DOT_SIDE = BOX_SIDE + 1;
const HORIZONTAL_LINES = BOX_SIDE * DOT_SIDE;
const DOT_ORIGIN = 42;
const DOT_GAP = 54;
const TARGET_REACH = DOT_GAP / 2;

export function lineDots(line: number): [number, number] {
  if (line < HORIZONTAL_LINES) {
    const row = Math.floor(line / BOX_SIDE);
    const column = line % BOX_SIDE;
    const first = row * DOT_SIDE + column + 1;
    return [first, first + 1];
  }
  const vertical = line - HORIZONTAL_LINES;
  const row = Math.floor(vertical / DOT_SIDE);
  const column = vertical % DOT_SIDE;
  const first = row * DOT_SIDE + column + 1;
  return [first, first + DOT_SIDE];
}

function point(dot: number): { x: number; y: number } {
  const zeroBased = dot - 1;
  return {
    x: DOT_ORIGIN + (zeroBased % DOT_SIDE) * DOT_GAP,
    y: DOT_ORIGIN + Math.floor(zeroBased / DOT_SIDE) * DOT_GAP,
  };
}

export function linePath(line: number): string {
  const [first, second] = lineDots(line);
  const start = point(first);
  const end = point(second);
  return line < HORIZONTAL_LINES
    ? `M${start.x} ${start.y}H${end.x}`
    : `M${start.x} ${start.y}V${end.y}`;
}

export function lineName(
  line: number,
  owner: Participant | null,
  partnerName: string,
): string {
  const [first, second] = lineDots(line);
  const base = `Line between dot ${first} and dot ${second}`;
  if (owner === null) return base;
  return `${base}, ${owner === "me" ? "yours" : `${partnerName}'s`}`;
}

export function lineTarget(line: number): string {
  const [first, second] = lineDots(line);
  const start = point(first);
  const end = point(second);
  if (line < HORIZONTAL_LINES) {
    const middleX = (start.x + end.x) / 2;
    return [
      `${start.x},${start.y}`,
      `${middleX},${start.y - TARGET_REACH}`,
      `${end.x},${end.y}`,
      `${middleX},${start.y + TARGET_REACH}`,
    ].join(" ");
  }
  const middleY = (start.y + end.y) / 2;
  return [
    `${start.x},${start.y}`,
    `${start.x + TARGET_REACH},${middleY}`,
    `${end.x},${end.y}`,
    `${start.x - TARGET_REACH},${middleY}`,
  ].join(" ");
}

export function dotsStep(line: number, key: string): number | null {
  if (line < 0 || line >= HORIZONTAL_LINES * 2) return null;
  const horizontal = line < HORIZONTAL_LINES;
  if (horizontal) {
    const row = Math.floor(line / BOX_SIDE);
    const column = line % BOX_SIDE;
    if (key === "ArrowLeft") return column > 0 ? line - 1 : null;
    if (key === "ArrowRight") return column < BOX_SIDE - 1 ? line + 1 : null;
    if (key === "ArrowUp") return row > 0 ? HORIZONTAL_LINES + (row - 1) * DOT_SIDE + column : null;
    if (key === "ArrowDown") return row < BOX_SIDE ? HORIZONTAL_LINES + row * DOT_SIDE + column : null;
    return null;
  }

  const vertical = line - HORIZONTAL_LINES;
  const row = Math.floor(vertical / DOT_SIDE);
  const column = vertical % DOT_SIDE;
  if (key === "ArrowLeft") return column > 0 ? line - 1 : null;
  if (key === "ArrowRight") return column < BOX_SIDE ? line + 1 : null;
  const acrossColumn = Math.min(column, BOX_SIDE - 1);
  if (key === "ArrowUp") return row * BOX_SIDE + acrossColumn;
  if (key === "ArrowDown") return (row + 1) * BOX_SIDE + acrossColumn;
  return null;
}

export function dotsMoveLine(move: DotsMove, partnerName: string, last: boolean): string {
  const player = move.by === "me" ? "You" : partnerName;
  if (last) {
    return move.closed.length > 1
      ? `${player} closed the last two boxes.`
      : `${player} closed the last box.`;
  }
  // Every sentence names its line, so two closings in a row still read as two (a
  // live region that doesn't change says nothing).
  const [first, second] = lineDots(move.at);
  const drew = `${player} drew the line between dot ${first} and dot ${second}`;
  if (move.closed.length === 0) return `${drew}.`;
  const boxes = move.closed.length > 1 ? "two boxes" : "a box";
  return `${drew} and closed ${boxes}. ${move.by === "me" ? "You" : "They"} go again.`;
}

type TurnLineOptions = {
  partnerName: string;
  live: boolean;
  left: boolean;
  now: number;
};

export function dotsTurnLine(
  run: DotsAndBoxesRun,
  opts: TurnLineOptions,
): { heading: string; detail: string } {
  if (run.turn === null) return { heading: "", detail: "" };
  const latest = run.moves.at(-1);
  if (latest && latest.closed.length > 0 && latest.by === run.turn) {
    if (run.turn === "me") return { heading: "Go again.", detail: "You closed a box." };
    return {
      heading: `${opts.partnerName} goes again.`,
      detail: opts.live
        ? `${opts.partnerName} closed a box.`
        : `${opts.partnerName} closed a box. They go again whenever they're next here.`,
    };
  }
  const line = turnLine(run, opts);
  return run.turn === "me" && !line.detail
    ? { ...line, detail: "Close a box and you go again." }
    : line;
}

export function dotsMoment(run: DotsAndBoxesRun, partnerName: string): MomentText {
  const { mine, theirs } = run.score;
  if (run.winner === "me") {
    return { title: `You took it, ${mine} to ${theirs}`, detail: "All sixteen boxes closed" };
  }
  if (run.winner === "them") {
    return { title: `${partnerName} took it, ${theirs} to ${mine}`, detail: "All sixteen boxes closed" };
  }
  if (run.winner === "draw") {
    return { title: `A draw, ${mine} to ${theirs}`, detail: "All sixteen boxes closed" };
  }
  return { title: "You played Dots & Boxes together.", detail: "Played together" };
}
