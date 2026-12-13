// What the app remembered for the student is gone once they sign out: the notifications
// they last looked at, and that this phone held a finished student, are not left behind
// for the next person.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Services from "@/services";
import { AppProvider } from "@/state/AppProvider";
import { finishedStudentHere } from "@/state/persistence";
import { useApp } from "@/state/useApp";
import { MITS, ownProfile } from "@/test/fixtures";
import { jsonResponse, stubApi } from "@/test/http";

vi.mock("@/services", async (importOriginal) => {
  const real = await importOriginal<typeof Services>();
  const realtime = {
    status: "idle",
    onStatus: () => () => undefined,
    on: () => () => undefined,
    start: () => undefined,
    stop: () => undefined,
    wake: () => undefined,
    setVisible: () => undefined,
    joinDuo: () => undefined,
    isJoined: () => false,
    leaveDuo: () => undefined,
    enterRoom: () => undefined,
    leaveRoom: () => undefined,
    typing: () => undefined,
    stopTyping: () => undefined,
    movieReaction: () => undefined,
    mediaCommand: () => false,
  };
  return { ...real, realtime };
});

const forgotten = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useNotifications", () => ({ forgetNotifications: forgotten }));

const ALICE = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
  idVerified: true,
  profileComplete: true,
};

function SignOut() {
  const { session, logOut } = useApp();
  if (session.status !== "signedIn") return <p>Signed out</p>;
  return (
    <button type="button" onClick={() => void logOut()}>
      Sign out
    </button>
  );
}

describe("signing out", () => {
  beforeEach(() => {
    window.localStorage.clear();
    forgotten.mockClear();
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: ALICE }),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
      "GET /v1/matches": () => jsonResponse(200, { items: [], nextCursor: null }),
      "POST /v1/auth/logout": () => new Response(null, { status: 204 }),
    });
  });

  it("notes a finished student's phone for the next start, and forgets it again", async () => {
    render(
      <AppProvider>
        <SignOut />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(finishedStudentHere()).toBe(true);
    expect(await screen.findByText("Signed out")).toBeInTheDocument();
    expect(finishedStudentHere()).toBe(false);
  });

  it("leaves the last notifications list behind", async () => {
    render(
      <AppProvider>
        <SignOut />
      </AppProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("Signed out")).toBeInTheDocument();
    await waitFor(() => expect(forgotten).toHaveBeenCalled());
  });
});
