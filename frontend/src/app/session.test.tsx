import { fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/services/api";
import { AppProvider } from "@/state/AppProvider";
import { MITS, ownProfile } from "@/test/fixtures";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import { RequireCollege } from "./RequireCollege";
import { RequireHumanVerified } from "./RequireHumanVerified";
import { RequireOnboarding } from "./RequireOnboarding";
import { RequireSession } from "./RequireSession";

const ALICE = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
  profileComplete: true,
};
const signedIn = () => jsonResponse(200, { authenticated: true, user: ALICE });
const signedOut = () => jsonResponse(200, { authenticated: false, user: null });
const noProfile = () => problemResponse(404, "profile_not_found");
const aProfile = () => jsonResponse(200, ownProfile());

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
            <Route path="/checking" element={<p>checking</p>} />
            <Route element={<RequireHumanVerified />}>
              <Route element={<RequireCollege />}>
                <Route path="/onboarding" element={<p>onboarding</p>} />
                <Route element={<RequireOnboarding />}>
                  <Route path="/discover" element={<Discover />} />
                </Route>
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
    const fetchMock = stubApi({
      "GET /v1/auth/session": () =>
        jsonResponse(200, {
          authenticated: true,
          user: { ...ALICE, profileComplete: false },
        }),
    });
    renderAt("/discover");
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
    // No profile to fetch, so the app doesn't ask for one.
    expect(fetchMock.mock.calls.map(([url]) => String(url))).not.toContain(
      "/v1/profile/me",
    );
  });

  it("lets a student in when the server has their finished profile", async () => {
    stubApi({
      "GET /v1/auth/session": signedIn,
      "GET /v1/profile/me": aProfile,
      "GET /v1/me": () => jsonResponse(200, ALICE),
    });
    renderAt("/discover");
    expect(await screen.findByText("discover")).toBeInTheDocument();
  });

  it("shows the retry screen when the profile can't be loaded", async () => {
    stubApi({
      "GET /v1/auth/session": signedIn,
      "GET /v1/profile/me": () => problemResponse(503, "service_unavailable"),
    });
    renderAt("/discover");
    expect(
      await screen.findByText(
        "Can't reach Campus Crush.",
        {},
        { timeout: 5000 },
      ),
    ).toBeInTheDocument();
  });

  it("signs the student out when the server says the session ended", async () => {
    stubApi({
      "GET /v1/auth/session": signedIn,
      "GET /v1/profile/me": aProfile,
      "GET /v1/me": () => problemResponse(401, "session_expired"),
    });
    renderAt("/discover");
    expect(await screen.findByText("welcome")).toBeInTheDocument();
  });

  it("sends a student who hasn't passed the human check back to sign-up", async () => {
    stubApi({
      "GET /v1/auth/session": () =>
        jsonResponse(200, {
          authenticated: true,
          user: { ...ALICE, humanVerified: false, profileComplete: false },
        }),
    });
    renderAt("/onboarding");
    expect(await screen.findByText("signup")).toBeInTheDocument();
  });

  it("holds an account with no college yet, instead of ending it", async () => {
    // A student whose college hasn't issued them an address signs up with any
    // email and proves the college with a photo of their ID. Signing them out
    // would throw away the account they just made.
    const fetchMock = stubApi({
      "GET /v1/auth/session": () =>
        jsonResponse(200, {
          authenticated: true,
          user: { ...ALICE, college: null },
        }),
      "POST /v1/auth/logout": () => new Response(null, { status: 204 }),
    });
    renderAt("/onboarding");
    expect(await screen.findByText("checking")).toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
    ).toBe(false);
  });

  it("offers a retry when the API can't be reached, instead of guessing", async () => {
    let reachable = false;
    stubApi({
      "GET /v1/auth/session": () => {
        if (!reachable) throw new TypeError("Failed to fetch");
        return signedIn();
      },
      "GET /v1/profile/me": noProfile,
    });
    renderAt("/onboarding");

    expect(
      await screen.findByText(
        "Can't reach Campus Crush.",
        {},
        { timeout: 3000 },
      ),
    ).toBeInTheDocument();
    reachable = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("onboarding")).toBeInTheDocument();
  });
});
