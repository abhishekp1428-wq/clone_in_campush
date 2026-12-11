import { fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { DiscoveryProfile, Duo, ProfileId } from "@/types";
import DuoActivity from "./DuoActivity";

const app = {
  clock: Date.parse("2026-11-26T18:00:00Z"),
  enterRoom: vi.fn(),
  leaveRoom: vi.fn(),
  sendInvitation: vi.fn(async () => undefined),
  startActivity: vi.fn(() => new Promise<never>(() => undefined)),
  answerActivity: vi.fn(),
  endActivity: vi.fn(),
  setStarter: vi.fn(),
};
vi.mock("@/state/useApp", () => ({ useApp: () => app }));
vi.mock("@/components/ui/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => true,
}));
vi.mock("@/components/duo/activities/LikelyGame", () => ({
  LikelyGame: () => <p>The Who's More Likely screen</p>,
  LikelyAfterDarkGame: () => <p>The After Dark pack screen</p>,
}));

const kavya = { id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId, name: "Kavya" } as DiscoveryProfile;

function context(duo: Duo): DuoContext {
  return {
    duo,
    profile: kavya,
    signals: [],
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: undefined },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    playback: {} as DuoContext["playback"],
    contentLoading: false,
    openRoom: vi.fn(),
  };
}

function open(kind: string, afterDark: Duo["afterDark"]) {
  const duo: Duo = { ...newDuo("duo-1", kavya.id, 1), afterDark };
  return render(
    <MemoryRouter initialEntries={[`/duo/duo-1/play/${kind}`]}>
      <Routes>
        <Route element={<Outlet context={context(duo)} />}>
          <Route path="/duo/:duoId/room/games" element={<p>The Games screen</p>} />
          <Route path="/duo/:duoId/play/:activity" element={<DuoActivity />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("an After dark game's page", () => {
  it.each([
    { mine: false, theirs: false },
    { mine: true, theirs: false },
    { mine: false, theirs: true },
  ])("says After dark is off, and nothing else, while either has it off: %o", (afterDark) => {
    open("who_more_likely_after_dark", afterDark);
    expect(screen.getByText("After dark is off in this Duo.")).toBeInTheDocument();
    expect(screen.queryByText("The After Dark pack screen")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /play|start/i })).not.toBeInTheDocument();
  });

  it("doesn't name the game while it's off", () => {
    open("truth_or_dare", { mine: true, theirs: false });
    expect(screen.queryByText("Truth or Dare")).not.toBeInTheDocument();
  });

  it("goes back to the games from there", () => {
    open("truth_or_dare", { mine: true, theirs: false });
    fireEvent.click(screen.getByRole("button", { name: "Back to games" }));
    expect(screen.getByText("The Games screen")).toBeInTheDocument();
  });

  it("doesn't name the game to the other person while it's off", () => {
    open("swim_team", { mine: false, theirs: true });
    for (const call of app.enterRoom.mock.calls) expect(call).not.toContain("swim_team");
  });

  it("leaves every other game alone", () => {
    open("who_more_likely", { mine: false, theirs: false });
    expect(screen.queryByText("After dark is off in this Duo.")).not.toBeInTheDocument();
  });
});
