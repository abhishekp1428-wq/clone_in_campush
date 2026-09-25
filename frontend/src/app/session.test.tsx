import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/services/api";
import { AppProvider } from "@/state/AppProvider";
import { initialAppState, saveAppState } from "@/state/persistence";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import { RequireHumanVerified } from "./RequireHumanVerified";
import { RequireOnboarding } from "./RequireOnboarding";
import { RequireSession } from "./RequireSession";

const MITS = { id: "0192f5c0-0000-7000-8000-00000000c011", slug: "mits-gwalior", name: "MITS Gwalior", city: "Gwalior" };
const ALICE = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
};
const BOB_ID = "0192f7a0-0000-7000-8000-000000000b0b";

const signedIn = () => jsonResponse(200, { authenticated: true, user: ALICE });
const signedOut = () => jsonResponse(200, { authenticated: false, user: null });

/** A protected screen that calls the API once, like every real one will. */
function Discover() {
  useEffect(() => {
    api.get("/v1/me").catch(() => undefined);
  }, []);
  return <p>discover</p>;
}

function renderAt(path: string) {
  render(
    <AppProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/welcome" element={<p>welcome</p>} />
          <Route path="/signup" element={<p>signup</p>} />
          <Route element={<RequireSession />}>
            <Route element={<RequireHumanVerified />}>
              <Route path="/onboarding" element={<p>onboarding</p>} />
              <Route element={<RequireOnboarding />}>
                <Route path="/discover" element={<Discover />} />
              </Route>
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  );
}

describe("session routing", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it("sends signed-out visitors to Welcome", async () => {
    stubApi({ "GET /v1/auth/session": signedOut });
    renderAt("/discover");
    expect(await screen.findByText("welcome")).toBeInTheDocument();
  });

  it("sends a signed-in student without a profile to onboarding", async () => {
    stubApi({ "GET /v1/auth/session": signedIn });
    renderAt("/discover");
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("restores the signed-in student's own saved state, never another's", async () => {
    // Bob finished onboarding on this browser; Alice didn't.
    saveAppState(BOB_ID, { ...initialAppState(0), onboardingComplete: true });
    stubApi({ "GET /v1/auth/session": signedIn });
    renderAt("/discover");
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });

  it("lets a student with a finished profile in", async () => {
    saveAppState(ALICE.id, { ...initialAppState(0), onboardingComplete: true, plan: "free" });
    stubApi({
      "GET /v1/auth/session": signedIn,
      "GET /v1/me": () => jsonResponse(200, ALICE),
    });
    renderAt("/discover");
    expect(await screen.findByText("discover")).toBeInTheDocument();
  });

  it("signs the student out when the server says the session ended", async () => {
    saveAppState(ALICE.id, { ...initialAppState(0), onboardingComplete: true, plan: "free" });
    stubApi({
      "GET /v1/auth/session": signedIn,
      "GET /v1/me": () => problemResponse(401, "session_expired"),
    });
    renderAt("/discover");
    expect(await screen.findByText("welcome")).toBeInTheDocument();
  });

  it("sends a student who hasn't passed the human check back to sign-up", async () => {
    stubApi({
      "GET /v1/auth/session": () =>
        jsonResponse(200, { authenticated: true, user: { ...ALICE, humanVerified: false } }),
    });
    renderAt("/onboarding");
    expect(await screen.findByText("signup")).toBeInTheDocument();
  });

  it("ends a session whose account never verified a college", async () => {
    const fetchMock = stubApi({
      "GET /v1/auth/session": () =>
        jsonResponse(200, { authenticated: true, user: { ...ALICE, college: null } }),
      "POST /v1/auth/logout": () => new Response(null, { status: 204 }),
    });
    renderAt("/onboarding");
    expect(await screen.findByText("welcome")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(true);
  });

  it("offers a retry when the API can't be reached, instead of guessing", async () => {
    let reachable = false;
    stubApi({
      "GET /v1/auth/session": () => {
        if (!reachable) throw new TypeError("Failed to fetch");
        return signedIn();
      },
    });
    renderAt("/onboarding");

    expect(await screen.findByText("Can't reach Campus Crush.", {}, { timeout: 3000 })).toBeInTheDocument();
    reachable = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });
});
