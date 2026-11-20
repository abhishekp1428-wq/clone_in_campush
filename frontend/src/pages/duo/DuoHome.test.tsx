import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { DuoContext } from "@/components/duo/duoContext";
import { UNKNOWN_PRESENCE } from "@/lib/duo";
import { describeSignal, type SharedSignal } from "@/lib/sharedContext";
import { newDuo } from "@/state/duo/model";
import type { DiscoveryProfile, Duo, DuoInvitation, ProfileId, SharedMoment } from "@/types";
import DuoHome from "./DuoHome";

const NOW = Date.parse("2026-11-20T18:00:00Z");

const app = {
  flags: { firstDuoWelcomeSeen: true },
  setFlag: vi.fn(),
  clock: NOW,
  markMomentsSeen: vi.fn(),
  isPartnerTyping: () => false,
  respondToInvitation: vi.fn(async () => undefined),
  seeInvitation: vi.fn(),
  sendInvitation: vi.fn(async () => undefined),
  setDuoMuted: vi.fn(async () => undefined),
  blockProfile: vi.fn(async () => undefined),
  unmatch: vi.fn(),
};

vi.mock("@/state/useApp", () => ({ useApp: () => app }));

const kavya: DiscoveryProfile = {
  id: "5f0d6f5e-4c3a-4b8e-9a1d-2e3f4a5b6c7d" as ProfileId,
  name: "Kavya",
  username: "kavya",
  age: 20,
  college: "MITS Gwalior",
  city: "Gwalior",
  campusLocation: "",
  bio: "",
  prompts: [],
  photos: ["https://media.test/kavya.jpg"],
  interests: [],
  vibes: [],
  campusRhythm: [],
  intention: "slow_burn" as DiscoveryProfile["intention"],
  customIntention: "",
  firstHangout: [],
  verified: true,
};

const signal = (kind: SharedSignal["kind"], values: string[]): SharedSignal => {
  const found = describeSignal(kind, values);
  if (!found) throw new Error(`no words for ${kind}`);
  return found;
};

function context(duo: Duo, signals: readonly SharedSignal[] = []): DuoContext {
  return {
    duo,
    profile: kavya,
    signals,
    viewer: null,
    partner: { role: "them", name: "Kavya", photo: kavya.photos[0] },
    me: { role: "me", name: "Shashank", photo: undefined },
    presence: UNKNOWN_PRESENCE,
    playback: {} as DuoContext["playback"],
    contentLoading: false,
    openRoom: vi.fn(),
  };
}

function open(duo: Duo, signals: readonly SharedSignal[] = [], state: unknown = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: `/duo/${duo.id}`, state }]}>
      <Routes>
        <Route element={<Outlet context={context(duo, signals)} />}>
          <Route path="/duo/:duoId" element={<DuoHome />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

const fresh = (): Duo => newDuo("duo-1", kavya.id, NOW - 60 * 60_000);

const invitation: DuoInvitation = {
  id: "inv-1",
  from: "them",
  room: "games",
  activity: "book_cricket",
  createdAt: NOW - 4 * 60_000,
  status: "pending",
  respondedAt: null,
  expiresAt: NOW + 60 * 60_000,
};

describe("the Duo home", () => {
  it("leads with the partner's name as the page heading", () => {
    open(fresh());
    expect(screen.getByRole("heading", { level: 1, name: "Kavya" })).toBeInTheDocument();
    expect(screen.getByText("and you, matched today")).toBeInTheDocument();
  });

  it("has no Your move when nothing is waiting", () => {
    open(fresh());
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
  });

  it("puts an invitation in Your move, with Join and Not now", () => {
    open({ ...fresh(), invitations: [invitation] });
    const move = screen.getByRole("group", { name: "Your move" });
    expect(within(move).getByText("Kavya invited you to Book Cricket.")).toBeInTheDocument();
    expect(within(move).getByRole("button", { name: "Join Kavya" })).toBeInTheDocument();
    expect(within(move).getByRole("button", { name: "Not now" })).toBeInTheDocument();
  });

  it("says plainly that nothing has been kept yet", () => {
    open(fresh());
    expect(screen.getByText("Nothing kept yet. Finish a game and it lands here.")).toBeInTheDocument();
  });

  it("says plainly that nothing has been said yet", () => {
    open(fresh());
    expect(screen.getByText("Nothing said yet.")).toBeInTheDocument();
    expect(screen.getByText('Start with something better than "hey".')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Write to Kavya…" })).toBeInTheDocument();
  });

  it("keeps Plan a hangout closed, and says why, until you've done something together", () => {
    open(fresh());
    expect(screen.getByText("Plan a hangout")).toBeInTheDocument();
    expect(screen.getByText("Opens once you've done something together")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Plan a hangout/ })).not.toBeInTheDocument();
  });

  it("opens Music and Movie from day one", () => {
    open(fresh());
    expect(screen.getByRole("button", { name: /^Music/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Movie/ })).toBeInTheDocument();
  });

  it("opens Plan a hangout once you have", () => {
    open({ ...fresh(), roomVisits: { hangout: NOW - 1000 } });
    expect(screen.queryByText("Opens once you've done something together")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Plan a hangout/ })).toBeInTheDocument();
  });

  it("names a shared thing once, however the two lists spell it", () => {
    open(fresh(), [
      signal("hangout", ["Coffee & conversation"]),
      signal("rhythm", ["Café & conversations"]),
      signal("interests", ["Entrepreneurship"]),
    ]);
    const shared = screen.getByText(/You both picked/);
    expect(shared).toHaveTextContent("You both picked coffee & conversation and entrepreneurship.");
    expect(within(shared).getAllByText(/conversation/i)).toHaveLength(1);
  });

  it("offers tonight's question when none is open", () => {
    open(fresh());
    expect(screen.getByText("One real question, answered by both of you")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Answer tonight's question" })).toBeInTheDocument();
  });

  it("ends by saying who can see it", () => {
    open(fresh());
    expect(screen.getByText("Only you two can see this Duo")).toBeInTheDocument();
  });

  it("keeps the latest three moments out as stubs, and counts them all", () => {
    const moment = (i: number): SharedMoment => ({
      id: `m${i}`,
      room: "games",
      type: "this_or_that",
      title: `You both picked option ${i}.`,
      detail: "",
      createdAt: NOW - (10 - i) * 60_000,
      runId: `r${i}`,
    });
    open({ ...fresh(), moments: [1, 2, 3, 4].map(moment) });
    expect(screen.getByRole("button", { name: "All 4" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^This or That/ })).toHaveLength(3);
    expect(screen.getByText(/You both picked option 4 ·/)).toBeInTheDocument();
    expect(screen.queryByText(/You both picked option 1 ·/)).not.toBeInTheDocument();
  });

  it("shows how your own invitation is going, and offers a way in once they join", () => {
    const mine: DuoInvitation = { ...invitation, from: "me", room: "music", activity: null };
    open({ ...fresh(), invitations: [{ ...mine, status: "sent" }] });
    expect(screen.getByText("Invitation to Music Room sent")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Your move" })).not.toBeInTheDocument();
  });

  it("goes into the room they joined you in", () => {
    const joined: DuoInvitation = {
      ...invitation,
      from: "me",
      room: "music",
      activity: null,
      status: "accepted",
      respondedAt: NOW - 60_000,
    };
    open({ ...fresh(), invitations: [joined] });
    expect(screen.getByText("Kavya joined you in Music Room")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go" })).toBeInTheDocument();
  });

  it("lands the staple only on the visit the Match Moment hands over", () => {
    const { container, unmount } = open(fresh(), [], { fromMatch: true });
    expect(container.querySelector(".animate-stamp")).not.toBeNull();
    unmount();
    expect(open(fresh()).container.querySelector(".animate-stamp")).toBeNull();
  });
});
