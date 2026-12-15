import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { afterLayout, layOut } from "@/test/layout";
import { AppShell } from "./AppShell";

const { appState } = vi.hoisted(() => ({
  appState: { duos: [] as Array<{ conversation: { unread: number } }>, clock: 0 },
}));
vi.mock("@/state/useApp", () => ({ useApp: () => appState }));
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

beforeEach(() => appState.duos.splice(0));

describe("the tab bar", () => {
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

  it("shows unread messages on Chats, not Matches", () => {
    appState.duos.push({ conversation: { unread: 2 } });
    shell();

    expect(screen.getByRole("link", { name: "Chats, 2 new" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Matches" })).toBeInTheDocument();
  });
});
