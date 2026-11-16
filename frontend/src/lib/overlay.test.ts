import { describe, expect, it, vi } from "vitest";
import { clampOverlay, drawOverlays, wrap, type TextOverlay } from "./overlay";

const overlay = (patch: Partial<TextOverlay> = {}): TextOverlay => ({
  id: "t1",
  text: "chai later?",
  x: 0.5,
  y: 0.5,
  size: 0.08,
  style: "plain",
  ...patch,
});

/** A context that records what was asked of it, and measures a fixed-width font. */
function fakeContext(charWidth = 10) {
  const calls: string[] = [];
  const context = {
    font: "",
    textAlign: "",
    textBaseline: "",
    fillStyle: "",
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetY: 0,
    measureText: (text: string) => ({ width: text.length * charWidth }),
    fillText: (text: string, x: number, y: number) =>
      calls.push(`fillText:${text}@${Math.round(x)},${Math.round(y)}`),
    fill: () => calls.push("fill"),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    arcTo: vi.fn(),
    closePath: vi.fn(),
  };
  return { context: context as unknown as CanvasRenderingContext2D, calls };
}

describe("words written on a photo", () => {
  it("stays inside the frame wherever the finger stopped", () => {
    expect(clampOverlay(overlay({ x: 1.4, y: -0.3 }))).toMatchObject({ x: 0.98, y: 0.02 });
    expect(clampOverlay(overlay({ x: 0.5, y: 0.5 }))).toMatchObject({ x: 0.5, y: 0.5 });
  });

  it("breaks a long line rather than running off the photo", () => {
    const { context } = fakeContext();
    // 100px of room, 10px a character: about ten characters a line.
    expect(wrap(context, "one two three four five", 100)).toEqual(["one two", "three four", "five"]);
  });

  it("cuts a word that cannot fit rather than dropping it or clipping it", () => {
    // 50px of room, 10px a character. Off both edges of the photo is worse
    // than a seam, and the whole word is still there.
    const { context } = fakeContext();
    const lines = wrap(context, "antidisestablishmentarianism", 50);
    expect(lines.join("")).toBe("antidisestablishmentarianism");
    expect(Math.max(...lines.map((line) => line.length))).toBeLessThanOrEqual(5);
  });

  it("cuts a letter that cannot fit on a line of its own, rather than looping", () => {
    const { context } = fakeContext(80);
    expect(wrap(context, "wide", 50)).toEqual(["w", "i", "d", "e"]);
  });

  it("honours line breaks the student typed", () => {
    const { context } = fakeContext();
    expect(wrap(context, "see you\nat the gate", 1000)).toEqual(["see you", "at the gate"]);
  });

  it("draws nothing for text that is only spaces", () => {
    const { context, calls } = fakeContext();
    drawOverlays(context, [overlay({ text: "   " })], 400, 500);
    expect(calls).toEqual([]);
  });

  it("places the words where they were put, as a fraction of the frame", () => {
    const { context, calls } = fakeContext();
    drawOverlays(context, [overlay({ text: "hi", x: 0.25, y: 0.5 })], 400, 500);
    // A quarter across 400px, halfway down 500px.
    expect(calls).toEqual(["fillText:hi@100,250"]);
  });

  it("paints a backing shape behind highlighted words", () => {
    const { context, calls } = fakeContext();
    drawOverlays(context, [overlay({ text: "hi", style: "highlight" })], 400, 500);
    expect(calls[0]).toBe("fill");
    expect(calls[1]).toContain("fillText:hi");
  });

  it("centres several lines on the point, not under it", () => {
    const { context, calls } = fakeContext();
    const long = "one two three four five six seven eight nine ten eleven twelve";
    drawOverlays(context, [overlay({ text: long, y: 0.5 })], 400, 500);
    const ys = calls.map((call) => Number(call.split(",")[1]));
    expect(ys.length).toBeGreaterThan(1);
    // The block straddles the point rather than hanging below it, which is
    // what "I put it in the middle" has to mean.
    expect(((ys[0] ?? 0) + (ys[ys.length - 1] ?? 0)) / 2).toBe(250);
  });
});
