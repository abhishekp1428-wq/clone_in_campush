import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ACTIVITIES } from "@/config/activities";
import type { ActivityKind } from "@/types";
import { GAME_MARKS } from ".";

// Every kind the app knows, read from the catalogue (a Record over ActivityKind),
// so a new kind without a mark fails here as well as in the type checker.
const KINDS = Object.keys(ACTIVITIES) as ActivityKind[];

/** Every `url(#…)` a drawing points at. */
function references(root: Element): string[] {
  return [...root.querySelectorAll("*")].flatMap((el) =>
    [...el.attributes].flatMap((a) => [...a.value.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1] ?? "")),
  );
}

describe("GAME_MARKS", () => {
  it("has a mark for every activity kind", () => {
    expect(KINDS.length).toBeGreaterThanOrEqual(15);
    for (const kind of KINDS) expect(GAME_MARKS[kind], kind).toBeTypeOf("function");
  });

  it.each(KINDS)("%s draws one 64-unit svg, hidden from screen readers without a title", (kind) => {
    const Mark = GAME_MARKS[kind];
    const { container } = render(<Mark className="size-9" />);
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("viewBox", "0 0 64 64");
    expect(svg).toHaveAttribute("role", "img");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveClass("size-9");
    expect(container.querySelector("svg title")).toBeNull();
  });

  it.each(KINDS)("%s is named by its title when given one", (kind) => {
    const Mark = GAME_MARKS[kind];
    render(<Mark title={ACTIVITIES[kind].title} />);
    const svg = screen.getByRole("img", { name: ACTIVITIES[kind].title });
    expect(svg).not.toHaveAttribute("aria-hidden");
  });

  it.each(KINDS)("%s twice on one page keeps its pattern and filter ids apart", (kind) => {
    const Mark = GAME_MARKS[kind];
    const { container } = render(
      <>
        <Mark />
        <Mark />
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    // Each drawing only points at its own defs, never at the other copy's.
    for (const svg of container.querySelectorAll("svg")) {
      for (const ref of references(svg)) expect(svg.querySelector(`[id="${ref}"]`), ref).not.toBeNull();
    }
  });

  it.each(KINDS)("%s is drawn in both pens, with token colours only", (kind) => {
    const Mark = GAME_MARKS[kind];
    const { container } = render(<Mark />);
    const paints = [...container.querySelectorAll("*")].flatMap((el) =>
      ["fill", "stroke", "flood-color"].map((name) => el.getAttribute(name)).filter((v): v is string => v !== null),
    );
    expect(paints, "the viewer's pen").toContain("hsl(var(--primary))");
    expect(paints, "the other person's pen").toContain("hsl(var(--ink))");
    // Tokens only: a paint is a token colour, a pattern of this drawing's own, or nothing.
    for (const paint of paints) expect(paint, kind).toMatch(/^(hsl\(var\(--[a-z-]+\)( \/ [\d.]+)?\)|url\(#.+\)|none)$/);
  });
});
