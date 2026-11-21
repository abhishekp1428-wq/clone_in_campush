/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The games play to one clock: every duration, delay and stagger they use is a
// named timing in lib/motion.ts, never a number typed into a screen.

const src = resolve(process.cwd(), "src");

function tsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry): string[] => {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) return tsx(path);
    return /\.tsx$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

const GAME_SCREENS = [
  ...tsx(resolve(src, "components/duo/games")),
  ...[
    "SealedRoundsGame",
    "LikelyGame",
    "NeverGame",
    "StonePaperScissors",
    "NameGame",
    "NameSheet",
    "NameFields",
    "TimerBar",
    "BookCricket",
    "gameParts",
  ].map((name) => resolve(src, `components/duo/activities/${name}.tsx`)),
  resolve(src, "pages/duo/DuoActivity.tsx"),
];

/** A number of seconds or ms other than none. */
const N = String.raw`(?:0\.\d*[1-9]\d*|[1-9][\d.]*)(?![\w.])`;
const AD_HOC = [
  // `duration: 0.3`, `delay: reduce ? 0 : 0.1`, `delay={checked ? 0.5 : 0.3}`
  new RegExp(String.raw`\b(?:duration|delay)\s*(?::|=\{)\s*(?:[\w.!|&\s"=]+\?\s*[\w.]+\s*:\s*)?${N}`),
  // `index * 0.06`
  /\*\s*0\.\d/,
  // `const HOLD_MS = 1000`, `const STAGGER = 0.06`
  /\bconst\s+\w*(?:_MS|STAGGER|DELAY|DURATION)\s*=\s*[\d.]/,
];

describe("game timings", () => {
  it("are named in lib/motion.ts, not typed into a game screen", () => {
    const found = GAME_SCREENS.flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .map((line, i) => ({ where: `${path}:${i + 1}`, line: line.trim() }))
        .filter(({ line }) => AD_HOC.some((pattern) => pattern.test(line))),
    );
    expect(found).toEqual([]);
  });

  it("would see one", () => {
    for (const line of [
      "transition={{ duration: reduce ? 0 : 0.3, ease: EASE_OUT_QUINT }}",
      'delay: reduce || phase !== "choose" ? 0 : index * 0.06',
      "delay={checked ? 0.5 : 0.3}",
      "const HOLD_MS = 1000;",
      "const STAGGER = 0.06;",
    ]) {
      expect(AD_HOC.some((pattern) => pattern.test(line)), line).toBe(true);
    }
    for (const line of [
      "transition={{ ...QUESTION, duration: reduce ? 0 : QUESTION.duration }}",
      "transition={{ duration: left / 1000, ease: \"linear\" }}",
      "const OVER = 6;",
    ]) {
      expect(AD_HOC.some((pattern) => pattern.test(line)), line).toBe(false);
    }
  });
});
