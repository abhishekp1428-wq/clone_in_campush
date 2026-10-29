/**
 * The viewport is viewport-fit=cover, so every page runs edge to edge: under
 * the status bar and notch at the top, and under the home indicator at the
 * bottom. Anything pinned to a viewport edge has to inset itself out of the
 * way, or it lands on the clock, the battery, or the gesture bar.
 *
 * That is easy to forget and it only shows on a real handset. Chrome's device
 * emulation draws no status bar, so an emulated screenshot looks right while
 * the phone shows the logo sitting on the clock. This reads the source
 * instead, so a new pinned element cannot quietly skip the inset.
 *
 * If this fails, add the inset to the element the message names:
 *
 *   top:    pt-[max(0.75rem,env(safe-area-inset-top))]
 *   bottom: pb-[max(1rem,env(safe-area-inset-bottom))]
 *
 * An element that never meets an edge of a phone (desktop-only, say) opts out
 * with a "safe-area-exempt: <reason>" comment just above it.
 */
import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>(["/src/**/*.tsx", "!/src/**/*.test.tsx"], {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Pinned to the viewport. `absolute` is excluded: its parent sets the edge. */
const PINNED = /\b(?:fixed|sticky)\b/;
const AT_TOP = /\btop-0\b/;
/** bottom-0 through bottom-4: within the 34px the home indicator occupies. */
const AT_BOTTOM = /\bbottom-(?:0|0\.5|1|1\.5|2|2\.5|3|3\.5|4)\b/;

interface ClassAttribute {
  /** 1-based, for the failure message. */
  line: number;
  /** The attribute itself: the string, or everything inside the braces. */
  text: string;
  /** The attribute plus the lines after it, where a child may carry the inset. */
  region: string;
  /** The lines just before it, where an opt-out would be written. */
  preamble: string;
}

function classAttributes(source: string): ClassAttribute[] {
  const lines = source.split("\n");
  const found: ClassAttribute[] = [];
  const marker = "className=";
  for (let at = source.indexOf(marker); at !== -1; at = source.indexOf(marker, at + 1)) {
    const open = at + marker.length;
    let end = open;
    if (source[open] === '"') {
      end = source.indexOf('"', open + 1);
      if (end === -1) continue;
      end += 1;
    } else if (source[open] === "{") {
      // Brace matching, so a multi-line cn(...) is read whole.
      for (let depth = 0; end < source.length; end += 1) {
        if (source[end] === "{") depth += 1;
        else if (source[end] === "}" && --depth === 0) {
          end += 1;
          break;
        }
      }
    } else {
      continue;
    }
    const line = source.slice(0, at).split("\n").length;
    const text = source.slice(open, end);
    found.push({
      line,
      text,
      // The inset may sit on the element itself or on the child it wraps, as
      // the floating tab bar does, so look a little way past the attribute.
      region: `${text}\n${lines.slice(line - 1, line + 8).join("\n")}`,
      preamble: lines.slice(Math.max(0, line - 4), line - 1).join("\n"),
    });
  }
  return found;
}

const EDGES = [
  { edge: "top", at: AT_TOP, inset: "safe-area-inset-top" },
  { edge: "bottom", at: AT_BOTTOM, inset: "safe-area-inset-bottom" },
] as const;

describe("elements pinned to a viewport edge clear the notch and the home indicator", () => {
  it("reads the components", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(50);
  });

  for (const { edge, at, inset } of EDGES) {
    it(`every element pinned to the ${edge} insets for it`, () => {
      const missing: string[] = [];
      for (const [path, source] of Object.entries(sources)) {
        for (const attribute of classAttributes(source)) {
          if (!PINNED.test(attribute.text) || !at.test(attribute.text)) continue;
          if (attribute.region.includes(inset)) continue;
          if (attribute.preamble.includes("safe-area-exempt")) continue;
          missing.push(`${path}:${attribute.line}`);
        }
      }
      expect(missing, `pinned to the ${edge} without env(${inset})`).toEqual([]);
    });
  }
});
