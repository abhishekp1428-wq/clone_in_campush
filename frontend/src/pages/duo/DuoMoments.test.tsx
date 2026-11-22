import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { newDuo } from "@/state/duo/model";
import type { DiscoveryProfile, Duo, ProfileId, SharedMoment } from "@/types";
import DuoMoments from "./DuoMoments";

const NOW = Date.parse("2026-11-20T18:00:00Z");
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
    openRoom: () => undefined,
  };
}

function Elsewhere() {
  return <p>{`At ${useLocation().pathname}`}</p>;
}

function open(moments: SharedMoment[]) {
  const duo = { ...newDuo("duo-1", kavya.id, NOW - 86_400_000), moments };
  render(
    <MemoryRouter initialEntries={["/duo/duo-1/moments"]}>
      <Routes>
        <Route element={<Outlet context={context(duo)} />}>
          <Route path="/duo/:duoId/moments" element={<DuoMoments />} />
          <Route path="/duo/:duoId/*" element={<Elsewhere />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const moment = (type: SharedMoment["type"], room: SharedMoment["room"], title: string): SharedMoment => ({
  id: `m-${type}`,
  room,
  type,
  title,
  detail: "",
  createdAt: NOW - 60_000,
  runId: `r-${type}`,
});

describe("Your moments: Do it again", () => {
  it("opens the game a moment came from", () => {
    open([moment("stone_paper_scissors", "games", "You won 3–2.")]);
    fireEvent.click(screen.getByRole("button", { name: /You won 3–2/ }));
    fireEvent.click(screen.getByRole("button", { name: /Do it again/ }));
    expect(screen.getByText("At /duo/duo-1/play/stone_paper_scissors")).toBeInTheDocument();
  });

  it("opens the room for a movie night", () => {
    open([moment("movie_night", "movie", "You watched Monsoon Wedding.")]);
    fireEvent.click(screen.getByRole("button", { name: /You watched Monsoon Wedding/ }));
    fireEvent.click(screen.getByRole("button", { name: /Do it again/ }));
    expect(screen.getByText("At /duo/duo-1/room/movie")).toBeInTheDocument();
  });
});
