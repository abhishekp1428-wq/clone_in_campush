/// <reference types="node" />
import { readdirSync, readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

// A no-break space typed into the source looks like any other space: nobody
// reading or reviewing the line can tell it's there. Written as its escape, it can.

const src = resolve(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry): string[] => {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.(tsx?|css|json)$/.test(entry.name) ? [path] : [];
  });
}

describe("the source", () => {
  it("writes every no-break space as \\u00a0, never the invisible character", () => {
    const nbsp = String.fromCharCode(0xa0);
    const found = files(src).filter((path) => readFileSync(path, "utf8").includes(nbsp));
    expect(found.map((path) => relative(src, path))).toEqual([]);
  });
});
