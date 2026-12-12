/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The palette is calibrated, and this keeps it that way: every pairing the
// interface actually uses is measured against the real values in index.css, so a
// token can't drift below WCAG AA without failing the build.

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8").split(String.fromCharCode(13)).join("");

function tokens(block: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/--([a-z-]+):\s*(\d+ \d+% \d+%)\s*;/g)) {
    if (name && value) found[name] = value;
  }
  return found;
}

const between = (from: string, to: string) => css.slice(css.indexOf(from), css.indexOf(to, css.indexOf(from)));
const board = tokens(between(":root {", "@layer base {\n  * {"));
const paperSheet = tokens(between("@utility on-paper {", "}"));
const paper = { ...board, ...paperSheet };

function rgb(triple: string): [number, number, number] {
  const [h = 0, s = 0, l = 0] = triple.split(" ").map((part) => parseFloat(part));
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

function luminance(triple: string): number {
  const [r, g, b] = rgb(triple).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const AA = 4.5;

/** Every component's source, for checks a contrast table can't make. */
function sources(dir: string): [string, string][] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, string][] => {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "admin" ? [] : sources(path);
    return /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name) ? [[path, readFileSync(path, "utf8")]] : [];
  });
}

describe("nothing is set light on light", () => {
  // The words on the board are near-white, so they vanish on a near-white fill. It
  // happened once, in five places, and no behaviour test can see it: the text is
  // there, you just can't read it. Light fills carry ink, or use bg-paper.
  const nearWhite = /(?<![:\w-])bg-white(\/[5-9]\d)?(?![\w/-])/;
  const boardWords = /(?<![:\w-])text-(foreground|muted-foreground|primary-ink|gold-ink|white)(?![\w/-])/;

  it("finds no near-white fill carrying the board's words", () => {
    const found: string[] = [];
    for (const [path, source] of sources(resolve(process.cwd(), "src"))) {
      for (const literal of source.match(/"[^"\n]*"|`[^`\n]*`/g) ?? []) {
        if (nearWhite.test(literal) && boardWords.test(literal)) found.push(`${path}: ${literal}`);
      }
    }
    expect(found).toEqual([]);
  });
});

describe("the Duo's games and home paint in tokens", () => {
  it("has no literal colour in a drawing, so a token change reaches all of them", () => {
    const literal = /hsl\(\s*\d/;
    for (const dir of ["src/components/duo/games", "src/components/duo/home"]) {
      for (const [path, source] of sources(resolve(process.cwd(), dir))) {
        expect(literal.test(source), path).toBe(false);
      }
    }
  });

  it("keeps the chit bowl's clay and glaze on the board", () => {
    expect(board.clay).toBe("331 58% 23%");
    expect(board.glaze).toBe("332 49% 32%");
  });
});

describe("the palette is calibrated to WCAG AA", () => {
  it("reads the tokens", () => {
    expect(Object.keys(board).length).toBeGreaterThan(20);
    // The sheet's own values, read from `on-paper` itself: paper is light where the board is dark.
    expect(Object.keys(paperSheet).length).toBeGreaterThan(10);
    expect(paper.background).not.toBe(board.background);
  });

  const onTheBoard: readonly [string, string][] = [
    ["foreground", "background"],
    ["foreground", "card"],
    ["foreground", "popover"],
    ["muted-foreground", "background"],
    ["muted-foreground", "card"],
    ["muted-foreground", "popover"],
    ["primary-ink", "background"],
    ["primary-ink", "card"],
    ["primary-ink", "popover"],
    ["gold-ink", "background"],
    ["gold-ink", "card"],
    ["success", "background"],
    ["success", "card"],
    ["destructive", "background"],
    ["destructive", "card"],
    ["ink", "primary"],
    ["ink", "gold"],
    ["ink", "mor"],
    ["ink", "plum"],
    ["ink", "desk"],
    ["ink", "paper"],
    // The Duo home's Talk: their last message on a muted bubble, yours as the chat shows it.
    ["foreground", "muted"],
    ["background", "foreground"],
  ];

  it.each(onTheBoard)("%s on %s", (text, surface) => {
    expect(contrast(board[text] ?? "", board[surface] ?? "")).toBeGreaterThanOrEqual(AA);
  });

  // Inside a Duo the board is a shade warmer (`duo-atmosphere`), and the Duo home
  // sets its words straight on it: presence, the shared sentence, section heads, links.
  const duoBoard = /@utility duo-atmosphere \{[^}]*hsl\((\d+ \d+% \d+%)\)/.exec(css)?.[1] ?? "";

  it("reads the Duo's board", () => {
    expect(duoBoard).not.toBe("");
  });

  it.each(["foreground", "muted-foreground", "primary-ink", "gold-ink", "success"])(
    "%s on the Duo's board",
    (text) => {
      expect(contrast(board[text] ?? "", duoBoard)).toBeGreaterThanOrEqual(AA);
    },
  );

  const onPaper: readonly [string, string][] = [
    ["foreground", "background"],
    ["foreground", "card"],
    ["foreground", "muted"],
    ["muted-foreground", "background"],
    ["muted-foreground", "muted"],
    ["primary-ink", "background"],
    ["primary-ink", "muted"],
    ["gold-ink", "background"],
    ["success", "background"],
    ["destructive", "background"],
  ];

  it.each(onPaper)("%s on %s, on a paper sheet", (text, surface) => {
    expect(contrast(paper[text] ?? "", paper[surface] ?? "")).toBeGreaterThanOrEqual(AA);
  });

  // What the games set on a sheet (`bg-paper` re-scopes the same word tokens), each
  // named for where it is, so a token that drifts says what it broke.
  const gamesOnPaper: readonly [string, string, string][] = [
    ["ink words on paper: their answers, the cards", "ink", "background"],
    ["rani words on paper: your answers, your column", "primary-ink", "background"],
    ["ink words on a marigold row: an answer you both wrote", "ink", "gold"],
    ["muted words on paper: labels, their column head, points", "muted-foreground", "background"],
  ];

  it.each(gamesOnPaper)("%s", (_where, text, surface) => {
    expect(contrast(paper[text] ?? "", paper[surface] ?? "")).toBeGreaterThanOrEqual(AA);
  });

  it("keeps rani's pen on the Duo's board: the ring round a Petals offer, a fallen petal", () => {
    expect(contrast(board.primary ?? "", duoBoard)).toBeGreaterThanOrEqual(3);
  });

  // Rani itself is your pen on paper (the ring round your pick, your strokes), never
  // words there: a graphic, so WCAG's 3:1 for non-text applies, not 4.5:1.
  it("rani's pen on paper", () => {
    expect(contrast(paper.primary ?? "", paper.background ?? "")).toBeGreaterThanOrEqual(3);
  });

  // Never use: rani's pen on muted paper (`bg-muted`, `bg-secondary` or `bg-accent`
  // inside `on-paper`, all 12 65% 90%) is under the 3:1 floor for graphics. No game
  // draws it today; this pins the reason, so a board can't quietly start. If the
  // tokens change and this passes, the pairing is fine and this note can go.
  it("keeps rani off muted paper: its pen there is under 3:1", () => {
    expect(contrast(paper.primary ?? "", paper.muted ?? "")).toBeLessThan(3);
  });

  // A game's own paper: This or That's chart-paper stocks. Aubergine words sit on
  // every stock; rani is drawn on them over an aubergine edge (rani alone falls
  // under 3:1 there), so the edge is what has to read as a mark.
  const STOCKS = ["stock-parrot", "stock-lemon", "stock-sky", "stock-coral"] as const;

  it.each(STOCKS)("aubergine words on %s", (stock) => {
    expect(board[stock]).toBeDefined();
    expect(contrast(board.ink ?? "", board[stock] ?? "")).toBeGreaterThanOrEqual(AA);
  });

  it.each(STOCKS)("the aubergine edge under rani's ring on %s", (stock) => {
    expect(contrast(board.ink ?? "", board[stock] ?? "")).toBeGreaterThanOrEqual(3);
  });

  it("needs that edge: rani alone is under 3:1 on some stock", () => {
    expect(Math.min(...STOCKS.map((stock) => contrast(board.primary ?? "", board[stock] ?? "")))).toBeLessThan(3);
  });

  // The games' sheets are `bg-paper`, whose block in index.css re-scopes the words on
  // its own; every pair above reads `on-paper`. So each token `bg-paper` sets must
  // have `on-paper`'s value, or these checks measure a sheet nobody sees.
  const bgPaper = tokens(between('[class~="bg-paper"] {', "}"));
  // A token the two may set differently, and why. None today.
  const differsOnPurpose: Readonly<Record<string, string>> = {};

  it("gives bg-paper the same tokens as on-paper", () => {
    expect(Object.keys(bgPaper).length).toBeGreaterThan(5);
    for (const [name, value] of Object.entries(bgPaper)) {
      if (name in differsOnPurpose) continue;
      expect(paperSheet[name], `--${name}`).toBe(value);
    }
  });

  // A field's placeholder can carry information (Name Place Animal Thing shows the
  // round's letter in every empty field), so it reads like any other words on paper.
  const fieldPaper = between("@utility field-paper {", "@layer components");
  const placeholders = [...fieldPaper.matchAll(/placeholder \{\s*color: hsl\((\d+ \d+% \d+%)\)/g)].map(
    (match) => match[1] ?? "",
  );

  it("reads every placeholder colour of a paper field, on that field's paper", () => {
    expect(placeholders).toHaveLength(3);
    for (const colour of placeholders) {
      expect(contrast(colour, board.paper ?? "")).toBeGreaterThanOrEqual(AA);
    }
  });
});
