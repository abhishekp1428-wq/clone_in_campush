import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { afterLayout, layOut } from "@/test/layout";
import { TEXT_ZOOM_EVENT, useNarrowerThanText } from "./useNarrowerThanText";

function Box() {
  const { ref, narrow, textScale } = useNarrowerThanText<HTMLDivElement>(18);
  return <div ref={ref}>{`${narrow ? "narrow" : "wide"} ×${textScale}`}</div>;
}

afterEach(() => {
  document.documentElement.style.fontSize = "";
});

describe("useNarrowerThanText", () => {
  it("is narrow under that many rems of text, at normal text", async () => {
    layOut(250);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("narrow ×1")).toBeInTheDocument();
  });

  it("is wide with room for them", async () => {
    layOut(379);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("wide ×1")).toBeInTheDocument();
  });

  it("is narrow at Android's 200% text, where a rem container query still reads the same 379px as wide", async () => {
    // 18rem is 288px by the query's rem; the text is drawn at 32px a rem.
    layOut(379, 32);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("narrow ×2")).toBeInTheDocument();
  });

  it("isn't narrow when the element has no width (not laid out)", async () => {
    layOut(0);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("wide ×1")).toBeInTheDocument();
  });

  it("measures as it mounts, before the first paint, without waiting for its ResizeObserver", () => {
    layOut(250);
    // An observer that never reports: only the measure on mount can have decided.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe(): void {
          return undefined;
        }
        disconnect(): void {
          return undefined;
        }
      },
    );
    render(<Box />);
    expect(screen.getByText("narrow ×1")).toBeInTheDocument();
  });

  it("measures again when the phone's text size changes with the app open, though the element's width doesn't", async () => {
    layOut(379, 16);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("wide ×1")).toBeInTheDocument();
    // 100% -> 200% (MainActivity sets the text zoom, then says so): the box keeps its 379px.
    document.documentElement.style.fontSize = "32px";
    act(() => {
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
    });
    expect(screen.getByText("narrow ×2")).toBeInTheDocument();
    // And back.
    document.documentElement.style.fontSize = "16px";
    act(() => {
      window.dispatchEvent(new Event(TEXT_ZOOM_EVENT));
    });
    expect(screen.getByText("wide ×1")).toBeInTheDocument();
  });

  it("measures again on a window resize (rotation, browser zoom)", async () => {
    layOut(379, 16);
    render(<Box />);
    await afterLayout();
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(250);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByText("narrow ×1")).toBeInTheDocument();
  });
});
