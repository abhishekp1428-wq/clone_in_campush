import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequireHumanVerified } from "@/app/RequireHumanVerified";
import { RequireSession } from "@/app/RequireSession";
import { stepIndexOf } from "@/config/onboarding";
import { AppProvider } from "@/state/AppProvider";
import { MITS } from "@/test/fixtures";
import { jsonResponse, problemResponse, stubApi } from "@/test/http";
import { ApiError } from "@/services/api";
import { profileService } from "@/services";
import Onboarding from "./Onboarding";

const VERIFIED_STUDENT = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
  idVerified: true,
  profileComplete: false,
};

function renderOnboarding() {
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={["/onboarding"]}>
        <Routes>
          <Route path="/welcome" element={<p>welcome-page</p>} />
          <Route path="/signup" element={<p>signup-page</p>} />
          <Route element={<RequireSession />}>
            <Route element={<RequireHumanVerified />}>
              <Route path="/onboarding" element={<Onboarding />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  );
}

describe("Onboarding progress loading", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads saved progress for an authenticated student without an immediate autosave write", async () => {
    const fetchMock = stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/onboarding": () =>
        jsonResponse(200, {
          phase: "question",
          stepIndex: 0,
          completed: false,
          updatedAt: "2026-11-08T10:00:00Z",
          data: { name: "Aarushi", username: "aarushi" },
        }),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos: [] }),
      "POST /v1/profile/usernames/availability": () => jsonResponse(200, { available: ["aarushi"] }),
    });

    renderOnboarding();
    expect(await screen.findByDisplayValue("Aarushi")).toBeInTheDocument();

    await new Promise((resolve) => window.setTimeout(resolve, 600));
    const putCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(putCalls).toHaveLength(0);
  });

  it("redirects unauthenticated 401 failures to /welcome instead of showing a connection error", async () => {
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/onboarding": () => problemResponse(401, "unauthenticated"),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos: [] }),
      "POST /v1/profile/usernames/availability": () => jsonResponse(200, { available: ["aarushi"] }),
    });

    renderOnboarding();
    expect(await screen.findByText("welcome-page")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your progress.")).not.toBeInTheDocument();
  });

  it("redirects 403 verification failures to /signup", async () => {
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/onboarding": () => problemResponse(403, "human_verification_required"),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos: [] }),
      "POST /v1/profile/usernames/availability": () => jsonResponse(200, { available: ["aarushi"] }),
    });

    renderOnboarding();
    expect(await screen.findByText("signup-page")).toBeInTheDocument();
    expect(screen.queryByText("Couldn't load your progress.")).not.toBeInTheDocument();
  });

  it("shows server errors accurately and genuinely retries on click", async () => {
    let attempts = 0;
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos: [] }),
      "POST /v1/profile/usernames/availability": () => jsonResponse(200, { available: ["aarushi"] }),
    });
    vi.spyOn(profileService, "getOnboarding").mockImplementation(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new ApiError({
          kind: "http",
          status: 500,
          code: "internal_error",
          title: "Something went wrong on our side.",
        });
      }
      return {
        phase: "question",
        stepIndex: 0,
        completed: false,
        saved: true,
        data: {
          name: "Aarushi",
          username: "aarushi",
          dobDay: "",
          dobMonth: "",
          dobYear: "",
          gender: "",
          selfDescription: "",
          college: "",
          program: "",
          year: "",
          semester: "",
          graduationYear: "",
          city: "Gwalior",
          campusLocation: "",
          intention: "",
          customIntention: "",
          interests: [],
          vibes: [],
          campusRhythm: [],
          redFlags: [],
          customRedFlag: "",
          firstHangout: [],
          prompt1: { q: "", a: "" },
          photos: [],
          bio: "",
        },
      };
    });

    renderOnboarding();
    expect(await screen.findByText("Couldn't load your progress.")).toBeInTheDocument();
    expect(screen.getByText("Something went wrong on our side. Try again.")).toBeInTheDocument();
    expect(attempts).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByDisplayValue("Aarushi")).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("goes back to the answer the server refused, with its reason on the field until it's changed", async () => {
    const photos = [1, 2].map((n) => ({
      id: `photo-${n}`,
      url: `https://media.test/${n}.jpg`,
      thumbnailUrl: `https://media.test/${n}s.jpg`,
      width: 480,
      height: 640,
      videoUrl: null,
      durationMs: null,
    }));
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/onboarding": () =>
        jsonResponse(200, {
          phase: "question",
          stepIndex: stepIndexOf("preview"),
          completed: false,
          updatedAt: "2026-11-08T10:00:00Z",
          data: { name: "Aarushi", username: "aarushi", city: "Gwalior", bio: "Chai? 9876543210" },
        }),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos }),
      "PUT /v1/profile/me/photos": () => jsonResponse(200, { photos }),
      "PUT /v1/profile/onboarding": () => new Response(null, { status: 204 }),
    });
    vi.spyOn(profileService, "completeOnboarding").mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 422,
        code: "profile_invalid",
        title: "Some answers need another look.",
        fields: { bio: "Phone numbers can't go in your profile." },
      }),
    );

    renderOnboarding();
    fireEvent.click(await screen.findByRole("button", { name: /Looks good/ }));
    const bio = await screen.findByRole("textbox", { name: "Bio" });
    expect(screen.getByRole("alert")).toHaveTextContent("Phone numbers can't go in your profile.");
    fireEvent.change(bio, { target: { value: "Chai? Always." } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a connection error message for network failures and retries", async () => {
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: VERIFIED_STUDENT }),
      "GET /v1/profile/me/photos": () => jsonResponse(200, { photos: [] }),
      "POST /v1/profile/usernames/availability": () => jsonResponse(200, { available: ["aarushi"] }),
    });
    const spy = vi.spyOn(profileService, "getOnboarding").mockRejectedValue(
      new ApiError({
        kind: "network",
        status: 0,
        code: "network_error",
        title: "Network error",
      }),
    );

    renderOnboarding();
    expect(await screen.findByText("Couldn't load your progress.")).toBeInTheDocument();
    expect(
      screen.getByText("Check your connection and try again. Nothing you answered is lost."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  });
});
