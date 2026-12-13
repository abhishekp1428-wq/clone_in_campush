import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AppScreens from "./AppScreens";

// When the app is idle: held, so a test says when.
const idle = vi.hoisted(() => ({ task: null as (() => void) | null }));
vi.mock("@/lib/idle", () => ({
  whenIdle: (task: () => void) => {
    idle.task = task;
    return () => {
      idle.task = null;
    };
  },
}));

vi.mock("@/state/useApp", () => ({ useApp: () => ({ session: { status: "signedOut" } }) }));

// A screen's code, counted as it is fetched (a mocked module's factory runs on its first import).
const fetched = vi.hoisted(() => new Set<string>());
vi.mock("@/pages/duo/DuoLayout", () => (fetched.add("DuoLayout"), { default: () => null }));
vi.mock("@/pages/duo/DuoHome", () => (fetched.add("DuoHome"), { default: () => null }));
vi.mock("@/pages/duo/DuoChat", () => (fetched.add("DuoChat"), { default: () => null }));
vi.mock("@/pages/duo/DuoRoom", () => (fetched.add("DuoRoom"), { default: () => null }));
vi.mock("@/pages/duo/DuoActivity", () => (fetched.add("DuoActivity"), { default: () => null }));
vi.mock("@/pages/duo/DuoMoments", () => (fetched.add("DuoMoments"), { default: () => null }));
vi.mock("@/pages/Settings", () => (fetched.add("Settings"), { default: () => null }));
// The app opens on Campus, so its code starts arriving with the app's.
vi.mock("@/pages/Campus", () => (fetched.add("Campus"), { default: () => null }));

beforeEach(() => {
  idle.task = null;
});

describe("the app's screens", () => {
  it("are not fetched while the app is busy, apart from the one the address opens", async () => {
    render(
      <MemoryRouter initialEntries={["/not-a-screen"]}>
        <AppScreens />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: /isn't on the map/i })).toBeInTheDocument();
    // The test's own address is "/", which opens on Campus.
    expect([...fetched]).toEqual(["Campus"]);
  });

  it("then fetch the Duo's six, once the app is idle, and nothing else", async () => {
    render(
      <MemoryRouter initialEntries={["/not-a-screen"]}>
        <AppScreens />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: /isn't on the map/i });
    expect(idle.task).not.toBeNull();
    idle.task?.();
    await vi.waitFor(() =>
      expect([...fetched].sort()).toEqual(
        ["Campus", "DuoActivity", "DuoChat", "DuoHome", "DuoLayout", "DuoMoments", "DuoRoom"],
      ),
    );
  });
});
