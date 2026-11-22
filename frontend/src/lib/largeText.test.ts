import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Android scales every font in the app with the phone's font size, to 200%.
const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
const headingRule = /h1, h2, h3, \.font-display, \.font-shout, \.font-title \{ overflow-wrap: ([\w-]+); \}/;

describe("large text", () => {
  it("breaks a heading's word only when it alone is wider than its line", () => {
    // break-word, never anywhere: anywhere also lets a squeezed box split words
    // that had room ("End gam/e" in a pill at 200%).
    expect(css.match(headingRule)?.[1]).toBe("break-word");
  });
});
