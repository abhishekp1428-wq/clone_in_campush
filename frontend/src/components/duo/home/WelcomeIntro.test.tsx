import { render, screen, within } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WelcomeIntro } from "./WelcomeIntro";

const motion = { reduce: false };
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

beforeEach(() => {
  motion.reduce = false;
});

const sheet = () => screen.getByRole("heading", { name: "Welcome to your Duo." }).closest("section");

describe("the first Duo's welcome", () => {
  it("is a sheet of paper with its heading first: no kicker above it", () => {
    render(<WelcomeIntro open onStart={vi.fn()} />);
    const dialog = screen.getByRole("dialog", { name: "Welcome to your Duo." });
    expect(within(dialog).queryByText("Your Duo")).not.toBeInTheDocument();
    expect(sheet()).toHaveClass("on-paper", "bg-paper");
    expect(sheet()?.className).not.toMatch(/gradient/);
    expect(sheet()?.firstElementChild?.tagName).toBe("H2");
    expect(within(dialog).getByRole("button", { name: "Let's start" })).toHaveFocus();
  });

  it("slides up from below", () => {
    render(<WelcomeIntro open onStart={vi.fn()} />);
    expect(sheet()?.style.transform).toContain("translateY(60px)");
  });

  it("only fades with reduced motion: nothing moves", () => {
    motion.reduce = true;
    render(<WelcomeIntro open onStart={vi.fn()} />);
    expect(sheet()?.style.transform ?? "").not.toContain("translateY");
    for (const item of sheet()?.querySelectorAll("li") ?? []) {
      expect((item as HTMLElement).style.transform ?? "").not.toContain("translateY");
    }
  });
});

describe("the welcome at large text", () => {
  it("opens at its heading: focus goes to Let's start without scrolling to it", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    render(<WelcomeIntro open onStart={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Let's start" })).toHaveFocus();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it("scrolls as a whole when it's taller than the screen, and wraps its drawings rather than running off it", () => {
    render(<WelcomeIntro open onStart={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveClass("overflow-y-auto", "flex-col");
    expect(sheet()).toHaveClass("mt-auto");
    expect(sheet()?.querySelector("ul")?.className).toContain("repeat(auto-fit");
  });
});
