import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDuoContext } from "@/components/duo/duoContext";
import { userProfileFrom } from "@/lib/onboarding";
import type * as Services from "@/services";
import { profileCache } from "@/services";
import { newDuo } from "@/state/duo/model";
import { discoveryCard, ownProfile } from "@/test/fixtures";
import DuoLayout from "./DuoLayout";

const app = vi.hoisted(() => ({ duo: null as unknown, viewer: null as unknown }));

vi.mock("@/state/useApp", () => ({
  useApp: () => ({
    duos: [app.duo],
    currentUser: app.viewer,
    markDuoSeen: () => undefined,
    syncDuo: async () => undefined,
    loadActivities: async () => undefined,
    loadRooms: async () => undefined,
    presenceOf: () => ({ status: "unknown" }),
    deletedPartnerDuos: new Set(),
  }),
}));
vi.mock("@/hooks/useSharedPlayback", () => ({ useSharedPlayback: () => ({}) }));
vi.mock("@/services", async (importOriginal) => ({
  ...(await importOriginal<typeof Services>()),
  realtime: { joinDuo: () => undefined, leaveDuo: () => undefined },
}));

/** What a Duo screen is handed: who is in it, and how to draw them. */
function Faces() {
  const { partner, me } = useDuoContext();
  return (
    <ul>
      <li>{`partner ${partner.photo}`}</li>
      <li>{`me ${me.photo}`}</li>
    </ul>
  );
}

describe("a Duo's people", () => {
  beforeEach(() => {
    const { profile } = discoveryCard("person-1", "Kavya");
    profileCache.remember(profile);
    app.duo = newDuo("duo-1", profile.id, 1);
    app.viewer = userProfileFrom(ownProfile());
  });

  it("are drawn from the small copy of their photo: a Duo never draws one large", () => {
    render(
      <MemoryRouter initialEntries={["/duo/duo-1"]}>
        <Routes>
          <Route path="/duo/:duoId" element={<DuoLayout />}>
            <Route index element={<Faces />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/^partner .*person-1-main\/small\.jpg/)).toBeInTheDocument();
    expect(screen.getByText(/^me .*\/small\.jpg/)).toBeInTheDocument();
  });
});
