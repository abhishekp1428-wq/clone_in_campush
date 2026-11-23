import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { afterLayout, layOut } from "@/test/layout";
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

afterEach(() => {
  document.documentElement.style.fontSize = "";
});

describe("the app's frame", () => {
  it("keeps a strip of board behind the status bar, so pages never scroll under the clock", () => {
    shell();
    const scrim = document.querySelector("[data-status-bar-scrim]");
    expect(scrim).toHaveClass("fixed", "top-0", "h-[env(safe-area-inset-top)]", "bg-background", "pointer-events-none");
    expect(scrim).toHaveAttribute("aria-hidden", "true");
  });

  it("names each tab in words at normal text", async () => {
    layOut(379);
    shell();
    await afterLayout();
    expect(screen.getByText("Discover")).not.toHaveClass("hidden");
  });

  it("shows the tabs as icons alone when Android's text size leaves no room for the words, each still named", async () => {
    // A 411px phone at 200%: the words would only show as "Cam…", "Disco…", "Matc…".
    layOut(379, 32);
    shell();
    await afterLayout();
    expect(screen.getByText("Discover")).toHaveClass("hidden");
    for (const name of ["Campus", "Discover", "Matches", "Chats", "Profile"]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
  });
});
