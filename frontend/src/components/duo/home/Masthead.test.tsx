import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEXT_ZOOM_EVENT } from "@/hooks/useNarrowerThanText";
import { afterLayout, layOut } from "@/test/layout";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { Masthead, MastName } from "./Masthead";

/** The fit the name is drawn at now, read back from its font size (1 when unfitted). */
const fitOf = (el: Element | null) => Number(/([\d.]+) \*/.exec((el as HTMLElement | null)?.style.fontSize ?? "")?.[1] ?? 1);

/** Each word of the name drawn this many px wide before any fit; drawn smaller by the fit it's at. */
let drawn: Record<string, number> = {};
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute("data-word")) return { width: 0 } as DOMRect;
    return { width: (drawn[this.textContent ?? ""] ?? 0) * fitOf(this.closest("h1,p")) } as DOMRect;
  });
});
afterEach(() => {
  document.documentElement.style.fontSize = "";
});

const heading = () => screen.getByRole("heading", { level: 1 });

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
    expect(fitOf(heading())).toBeCloseTo(0.857, 2);
    // Never below Shrikhand's floor.
    expect(heading().style.fontSize).toMatch(/^max\(1\.25rem,/);
  });

  it("keeps its fitted size when its words fit", async () => {
    layOut(371);
    drawn = { Bob: 115, Kapoor: 210 };
    render(<MastName name="Bob Kapoor" />);
    await afterLayout();
    expect(heading().style.fontSize).not.toContain("*");
  });

  it("refits when the phone's text size changes with the app open, though the column's width doesn't", async () => {
    layOut(371, 16);
    drawn = { Bob: 115, Kapoor: 210 };
    render(<MastName name="Bob Kapoor" />);
    await afterLayout();
    expect(fitOf(heading())).toBe(1);

    // 100% -> 200%: the words draw twice as wide; nothing resizes the heading's box.
    document.documentElement.style.fontSize = "32px";
    drawn = { Bob: 230, Kapoor: 420 };
    act(() => {
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
    });
    expect(fitOf(heading())).toBeCloseTo(0.857, 2);

    // And back to 100%: it grows back to its full size.
    document.documentElement.style.fontSize = "16px";
    drawn = { Bob: 115, Kapoor: 210 };
    act(() => {
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
    });
    expect(fitOf(heading())).toBe(1);
  });

  it("fits once when two text-size changes arrive before the name is drawn again", async () => {
    layOut(371, 16);
    drawn = { Bob: 115, Kapoor: 210 };
    render(<MastName name="Bob Kapoor" />);
    await afterLayout();

    // Both events measure words still drawn at the old fit: scaling the pending
    // fit a second time would shrink the name twice.
    document.documentElement.style.fontSize = "32px";
    drawn = { Bob: 230, Kapoor: 420 };
    act(() => {
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
    });
    expect(fitOf(heading())).toBeCloseTo(0.857, 2);
  });
});

describe("the masthead's photos and lines", () => {
  const masthead = () => (
    <Masthead
      partner={{ role: "them", name: "Bob Kapoorswaminathan", photo: undefined }}
      me={{ role: "me", name: "Alice Rao", photo: undefined }}
      signals={[]}
      presence={UNKNOWN_PRESENCE}
      matchedAt={0}
      now={0}
      staple={false}
      onViewProfile={() => undefined}
    />
  );
  const row = () => screen.getByRole("button", { name: "View Bob Kapoorswaminathan's profile" }).parentElement;

  it("sits side by side on a phone at normal text", async () => {
    layOut(350, 16);
    render(masthead());
    await afterLayout();
    expect(row()).not.toHaveAttribute("data-narrow");
  });

  it("stacks at Android's 200% text, so a long name never runs off the edge", async () => {
    layOut(350, 32);
    render(masthead());
    await afterLayout();
    expect(row()).toHaveAttribute("data-narrow");
    expect(row()?.lastElementChild).toHaveClass("[overflow-wrap:anywhere]");
  });
});
