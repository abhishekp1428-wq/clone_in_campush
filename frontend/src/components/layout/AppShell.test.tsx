import { render } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "./AppShell";

vi.mock("@/state/useApp", () => ({ useApp: () => ({ duos: [], clock: 0 }) }));
vi.mock("./UpdateBar", () => ({ UpdateBar: () => null }));

function shell() {
  render(
    <MemoryRouter initialEntries={["/campus"]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route path="/campus" element={<h1>Campus</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("the app's frame", () => {
  it("keeps a strip of board behind the status bar, so pages never scroll under the clock", () => {
    shell();
    const scrim = document.querySelector("[data-status-bar-scrim]");
    expect(scrim).toHaveClass("fixed", "top-0", "h-[env(safe-area-inset-top)]", "bg-background", "pointer-events-none");
    expect(scrim).toHaveAttribute("aria-hidden", "true");
  });
});
