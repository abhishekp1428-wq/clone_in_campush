import { render, screen, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIVITIES } from "@/config/activities";
import { GAME_GROUPS } from "@/config/games";
import { Rooms } from "./Rooms";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

// jsdom has no IntersectionObserver; `whileInView` needs one to exist. Nothing ever comes into view here.
class NoIntersections {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}
beforeEach(() => {
  // Per test: the config unstubs globals after each one.
  vi.stubGlobal("IntersectionObserver", NoIntersections);
});

function section() {
  const { container } = render(<Rooms />);
  const duo = container.querySelector("section#duo");
  if (!(duo instanceof HTMLElement)) throw new Error("no #duo section");
  return duo;
}

const shown = GAME_GROUPS.filter((group) => group.id !== "afterDark" && group.kinds.length > 0);
const afterDark = GAME_GROUPS.find((group) => group.id === "afterDark");

describe("Rooms: what you can do in a Duo", () => {
  it("keeps its anchor and its heading", () => {
    const duo = section();
    expect(duo).toHaveAttribute("aria-labelledby", "duo-title");
    expect(screen.getByRole("heading", { level: 2, name: "A match shouldn't end at “hey”." })).toHaveAttribute("id", "duo-title");
    expect(duo).toHaveTextContent("It opens on whatever's waiting for you, with a game for tonight and every other one a tap away");
    expect(duo).toHaveTextContent("made-up demo catalogue");
  });

  it("lists every game the Duo has, by its real name, in its group", () => {
    section();
    expect(shown.length).toBeGreaterThan(0);
    for (const group of shown) {
      const list = screen.getByRole("list", { name: group.title });
      const items = within(list).getAllByRole("listitem");
      expect(items).toHaveLength(group.kinds.length);
      group.kinds.forEach((kind, i) => {
        expect(items[i]).toHaveTextContent(ACTIVITIES[kind].title);
      });
    }
    // Empty groups and After dark get no list of their own.
    for (const group of GAME_GROUPS.filter((g) => !shown.includes(g))) {
      expect(screen.queryByRole("list", { name: group.title })).toBeNull();
    }
  });

  it("never names an After dark game", () => {
    const duo = section();
    expect(afterDark?.kinds.length).toBeGreaterThan(0);
    for (const kind of afterDark?.kinds ?? []) {
      expect(duo).not.toHaveTextContent(ACTIVITIES[kind].title);
    }
    expect(duo).toHaveTextContent(
      "After dark: a few more, for later, only once you've both switched it on. Either of you can switch it off.",
    );
  });

  it("draws each game without making screen readers read the drawing", () => {
    section();
    const marks = shown.flatMap((group) => [...screen.getByRole("list", { name: group.title }).querySelectorAll("svg")]);
    expect(marks).toHaveLength(shown.reduce((n, group) => n + group.kinds.length, 0));
    for (const mark of marks) {
      expect(mark.closest('[aria-hidden="true"]')).not.toBeNull();
      expect(mark).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("draws the Duo home with its real sections, and nobody in it", () => {
    const duo = section();
    const home = screen.getByRole("list", { name: /duo, top to bottom/i });
    const rows = within(home).getAllByRole("listitem");
    const names = ["Your move", "Play", "Hang out", "Talk", "Kept"];
    expect(rows).toHaveLength(names.length);
    names.forEach((name, i) => expect(rows[i]).toHaveTextContent(name));
    expect(rows[0]).toHaveTextContent("Only when something's waiting for you.");
    expect(rows[1]).toHaveTextContent("Tonight's pick, and every game.");
    expect(rows[2]).toHaveTextContent("Music, a film, a plan to meet.");
    expect(rows[3]).toHaveTextContent("Your conversation.");
    expect(rows[4]).toHaveTextContent("What you've done together.");
    // No portraits, photos or named drawings anywhere in the section.
    expect(within(duo).queryAllByRole("img")).toHaveLength(0);
    expect(duo.querySelector("img")).toBeNull();
  });

  it("wraps the strip in a grid of 3 on a phone and 5 on a wide screen", () => {
    section();
    for (const group of shown) {
      const list = screen.getByRole("list", { name: group.title });
      expect(list.className).toMatch(/\bgrid-cols-3\b/);
      expect(list.className).toMatch(/\b(sm|lg):grid-cols-5\b/);
      expect(list.className).not.toMatch(/overflow-x-auto/);
    }
  });

  it("stays still under reduced motion", () => {
    motion.reduce = true;
    try {
      const duo = section();
      for (const el of [duo, ...duo.querySelectorAll<HTMLElement | SVGElement>("*")]) {
        const style = (el as HTMLElement).style;
        expect(style.transform, el.outerHTML.slice(0, 120)).toBe("");
        expect(style.translate).toBeFalsy();
        expect(style.scale).toBeFalsy();
        expect(style.rotate).toBeFalsy();
        expect(style.opacity === "" || style.opacity === "1").toBe(true);
      }
    } finally {
      motion.reduce = false;
    }
  });
});
