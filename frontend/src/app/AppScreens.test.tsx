import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberFinishedStudent } from "@/services/storage";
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

const app = vi.hoisted(() => ({ status: "signedOut" }));
vi.mock("@/state/useApp", () => ({ useApp: () => ({ session: { status: app.status } }) }));

// A screen's code, counted as it is fetched (a mocked module's factory runs on its first import).
const fetched = vi.hoisted(() => new Set<string>());
vi.mock("@/pages/duo/DuoLayout", () => (fetched.add("DuoLayout"), { default: () => null }));
vi.mock("@/pages/duo/DuoHome", () => (fetched.add("DuoHome"), { default: () => null }));
vi.mock("@/pages/duo/DuoChat", () => (fetched.add("DuoChat"), { default: () => null }));
vi.mock("@/pages/duo/DuoRoom", () => (fetched.add("DuoRoom"), { default: () => null }));
vi.mock("@/pages/duo/DuoActivity", () => (fetched.add("DuoActivity"), { default: () => null }));
vi.mock("@/pages/duo/DuoMoments", () => (fetched.add("DuoMoments"), { default: () => null }));
vi.mock("@/pages/Settings", () => (fetched.add("Settings"), { default: () => null }));
vi.mock("@/pages/Campus", () => (fetched.add("Campus"), { default: () => null }));

const DUO_SCREENS = ["DuoActivity", "DuoChat", "DuoHome", "DuoLayout", "DuoMoments", "DuoRoom"];

beforeEach(() => {
  idle.task = null;
  app.status = "signedOut";
  window.localStorage.clear();
  fetched.clear();
});

async function open(status: string, Screens: typeof AppScreens = AppScreens) {
  app.status = status;
  render(
    <MemoryRouter initialEntries={["/not-a-screen"]}>
      <Screens />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: /isn't on the map/i });
}

describe("the app's screens", () => {
  it("fetch nothing for someone who isn't signed in, however long the app is idle", async () => {
    await open("signedOut");
    expect(idle.task).toBeNull();
    expect([...fetched]).toEqual([]);
  });

  it("fetch the Duo's six, once a signed-in student's app is idle, and nothing else", async () => {
    await open("signedIn");
    expect([...fetched]).toEqual([]);
    expect(idle.task).not.toBeNull();
    idle.task?.();
    await vi.waitFor(() => expect([...fetched].sort()).toEqual(DUO_SCREENS));
  });

  it("start the one the address opens with the app's own code, on a phone whose last session was a finished student's", async () => {
    rememberFinishedStudent(true);
    // The module as the app first loads it: it starts what it starts as it is imported.
    vi.resetModules();
    const { default: Fresh } = await import("./AppScreens");
    await open("signedOut", Fresh);
    // The test's own address is "/", which opens on Campus.
    expect([...fetched]).toEqual(["Campus"]);
  }, 30_000);

  it("don't, on a phone that has no finished student on it: it may be a first visit that goes to sign-up", async () => {
    await open("signedOut");
    expect([...fetched]).toEqual([]);
  });
});
