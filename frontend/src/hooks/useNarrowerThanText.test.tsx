import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { afterLayout, layOut } from "@/test/layout";
import { useNarrowerThanText } from "./useNarrowerThanText";

function Box() {
  const { ref, narrow } = useNarrowerThanText<HTMLDivElement>(18);
  return <div ref={ref}>{narrow ? "narrow" : "wide"}</div>;
}

afterEach(() => {
  document.documentElement.style.fontSize = "";
});

describe("useNarrowerThanText", () => {
  it("is narrow under that many rems of text, at normal text", async () => {
    layOut(250);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("narrow")).toBeInTheDocument();
  });

  it("is wide with room for them", async () => {
    layOut(379);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("wide")).toBeInTheDocument();
  });

  it("is narrow at Android's 200% text, where a rem container query still reads the same 379px as wide", async () => {
    // 18rem is 288px by the query's rem; the text is drawn at 32px a rem.
    layOut(379, 32);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("narrow")).toBeInTheDocument();
  });

  it("isn't narrow before anything is laid out", async () => {
    layOut(0);
    render(<Box />);
    await afterLayout();
    expect(screen.getByText("wide")).toBeInTheDocument();
  });
});
