import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterLayout, layOut } from "@/test/layout";
import { MastName } from "./Masthead";

/** Each word of the name drawn this many px wide. */
let drawn: Record<string, number> = {};
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { width: this.hasAttribute("data-word") ? (drawn[this.textContent ?? ""] ?? 0) : 0 } as DOMRect;
  });
});
afterEach(() => {
  document.documentElement.style.fontSize = "";
});

describe("the masthead's name", () => {
  it("wraps between its words and never inside one", () => {
    render(<MastName name="Bob Kapoor" />);
    const name = screen.getByRole("heading", { level: 1, name: "Bob Kapoor" });
    expect(name).toHaveClass("[overflow-wrap:normal]", "font-display");
    expect(name.querySelectorAll("[data-word]")).toHaveLength(2);
  });

  it("shrinks by what its widest word overflows at Android's 200% text, which grows the font after it's fitted", async () => {
    // 371px of column; "Kapoor" drawn at twice the size it was fitted to.
    layOut(371, 32);
    drawn = { Bob: 230, Kapoor: 420 };
    render(<MastName name="Bob Kapoor" />);
    await afterLayout();
    const size = screen.getByRole("heading", { level: 1 }).style.fontSize;
    expect(size).toContain("0.857");
    // Never below Shrikhand's floor.
    expect(size).toMatch(/^max\(1\.25rem,/);
  });

  it("keeps its fitted size when its words fit", async () => {
    layOut(371);
    drawn = { Bob: 115, Kapoor: 210 };
    render(<MastName name="Bob Kapoor" />);
    await afterLayout();
    expect(screen.getByRole("heading", { level: 1 }).style.fontSize).not.toContain("*");
  });
});
