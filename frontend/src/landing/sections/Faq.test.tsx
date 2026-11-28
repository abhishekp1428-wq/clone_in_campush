import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Faq } from "./Faq";

function renderFaq() {
  return render(
    <MemoryRouter>
      <Faq />
    </MemoryRouter>,
  );
}

describe("Faq", () => {
  it.each([
    "Can anyone else see what we do in a Duo?",
    "Do the games keep score?",
    "What's After dark?",
  ])("asks %s as a summary", (q) => {
    const { container } = renderFaq();
    const summaries = [...container.querySelectorAll("summary")].map((s) => s.textContent);
    expect(summaries).toContain(q);
  });

  it("says After dark needs both of you, and either can switch it off", () => {
    renderFaq();
    const answer = screen.getByText(/A shelf of flirtier games/);
    expect(answer.textContent).toContain("both of you switch it on");
    expect(answer.textContent).toContain("either of you can switch it off");
  });

  it("puts the Duo questions before the browser question", () => {
    const { container } = renderFaq();
    const qs = [...container.querySelectorAll("summary")].map((s) => s.textContent ?? "");
    const browser = qs.indexOf("Can I use it in a browser?");
    expect(qs.indexOf("What's After dark?")).toBeGreaterThan(-1);
    expect(qs.indexOf("What's After dark?")).toBeLessThan(browser);
  });
});
