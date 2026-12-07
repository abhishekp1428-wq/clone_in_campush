import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequireHumanVerified } from "@/app/RequireHumanVerified";
import { RequireSession } from "@/app/RequireSession";
import { listenService, realtime } from "@/services";
import { AppProvider } from "@/state/AppProvider";
import { MITS, ownProfile } from "@/test/fixtures";
import { jsonResponse, stubApi } from "@/test/http";
import Music from "./Music";

const ALICE = {
  id: "0192f7a0-0000-7000-8000-00000000a11c",
  email: "alice@mitsgwl.ac.in",
  createdAt: "2026-09-24T10:00:00Z",
  college: MITS,
  humanVerified: true,
  idVerified: true,
  profileComplete: true,
};

const BOB_ID = "0192f7a0-0000-7000-8000-00000000b0b1";

const SAMPLE_TRACK = {
  id: "369bc4a2-4850-37a5-b5c0-dfa683ffa1c3",
  title: "Into the Unknown",
  artist: "Jon Björk",
  artworkUrl: "https://cdn.epidemicsound.com/cover.jpg",
  durationMs: 104_000,
  bpm: 92,
  isPreviewOnly: true,
  genres: ["Adventure"],
};

function renderMusic(initialPath = "/music") {
  return render(
    <AppProvider>
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route element={<RequireSession />}>
            <Route element={<RequireHumanVerified />}>
              <Route path="/music" element={<Music />} />
              <Route path="/music/join/:roomCode" element={<Music />} />
            </Route>
          </Route>
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  );
}

describe("Music + Listen Together", () => {
  beforeEach(() => {
    window.localStorage.clear();
    stubApi({
      "GET /v1/auth/session": () => jsonResponse(200, { authenticated: true, user: ALICE }),
      "GET /v1/profile/me": () => jsonResponse(200, ownProfile()),
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("searches Epidemic Sound tracks and plays/pauses/seeks in Solo mode", async () => {
    const searchSpy = vi.spyOn(listenService, "searchTracks").mockResolvedValue({
      tracks: [SAMPLE_TRACK],
      localPrototypeOnly: true,
      licensingNote: "Local prototype preview",
    });
    const streamSpy = vi.spyOn(listenService, "getTrackStream").mockResolvedValue({
      trackId: SAMPLE_TRACK.id,
      url: "https://pdn.epidemicsound.com/hls/test.m3u8",
      format: "hls",
      expiresAt: "2027-01-01T00:00:00Z",
      isPreviewOnly: true,
    });

    renderMusic();
    expect(await screen.findByText("Into the Unknown")).toBeInTheDocument();
    expect(screen.getByText("Jon Björk")).toBeInTheDocument();
    expect(screen.getByAltText("Into the Unknown artwork")).toHaveAttribute(
      "src",
      SAMPLE_TRACK.artworkUrl,
    );
    expect(searchSpy).toHaveBeenCalledWith("chill", 12);

    fireEvent.click(screen.getByRole("button", { name: "Play Into the Unknown" }));
    await waitFor(() => expect(streamSpy).toHaveBeenCalledWith(SAMPLE_TRACK.id));
    expect(await screen.findByRole("region", { name: "Solo player" })).toBeInTheDocument();

    const slider = screen.getByLabelText("Solo playback position") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "30000" } });
    expect(slider.value).toBe("30000");
  });

  it("shows participants and enforces controller-only UI in Listen Together", async () => {
    vi.spyOn(listenService, "searchTracks").mockResolvedValue({
      tracks: [SAMPLE_TRACK],
      localPrototypeOnly: true,
      licensingNote: "Local prototype preview",
    });
    vi.spyOn(listenService, "getTrackStream").mockResolvedValue({
      trackId: SAMPLE_TRACK.id,
      url: "https://pdn.epidemicsound.com/hls/test.m3u8",
      format: "hls",
      expiresAt: "2027-01-01T00:00:00Z",
      isPreviewOnly: true,
    });

    let eventHandler: ((ev: never) => void) | null = null;
    vi.spyOn(realtime, "on").mockImplementation((fn) => {
      eventHandler = fn as (ev: never) => void;
      return () => undefined;
    });
    vi.spyOn(realtime, "enterListenRoom").mockImplementation(() => undefined);
    vi.spyOn(realtime, "leaveListenRoom").mockImplementation(() => undefined);

    const joinedRoom = {
      roomId: "11111111-1111-4111-8111-111111111111",
      roomCode: "A7K9P2",
      hostUserId: BOB_ID,
      controllerUserId: BOB_ID,
      track: SAMPLE_TRACK,
      playback: {
        playing: false,
        positionMs: 0,
        effectiveAt: new Date().toISOString(),
        serverTime: new Date().toISOString(),
        version: 1,
        updatedByUserId: BOB_ID,
      },
      participants: [
        {
          userId: BOB_ID,
          displayName: "Bob",
          avatarUrl: null,
          role: "host" as const,
          isController: true,
          connected: true,
          joinedAt: new Date().toISOString(),
        },
        {
          userId: ALICE.id,
          displayName: "Alice",
          avatarUrl: null,
          role: "listener" as const,
          isController: false,
          connected: true,
          joinedAt: new Date().toISOString(),
        },
      ],
      localPrototypeOnly: true,
      licensingNote: "Local prototype preview",
      updatedAt: new Date().toISOString(),
    };

    const joinSpy = vi.spyOn(listenService, "joinRoom").mockResolvedValue(joinedRoom);

    renderMusic("/music/join/a7k9p2");
    await waitFor(() => expect(joinSpy).toHaveBeenCalledWith("A7K9P2"));
    expect(await screen.findByTestId("listen-room-code")).toHaveTextContent("A7K9P2");
    expect(screen.getByText("Participants (2)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play room track" })).toBeDisabled();

    // Simulate incoming WebSocket update when Bob starts playing
    expect(eventHandler).not.toBeNull();
    eventHandler!({
      type: "listen:room:updated",
      roomId: joinedRoom.roomId,
      version: 2,
      at: new Date().toISOString(),
      room: {
        ...joinedRoom,
        playback: {
          ...joinedRoom.playback,
          playing: true,
          positionMs: 12_000,
          version: 2,
        },
      },
    } as never);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Pause room track" })).toBeInTheDocument(),
    );
  });
});
