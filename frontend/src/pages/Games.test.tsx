import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRoomDto, GamesLobbyDto } from "@/services";
import Games from "./Games";

const navigateMock = vi.fn();
const lobbyMock = vi.fn<() => Promise<GamesLobbyDto>>();
const createRoomMock = vi.fn<() => Promise<GameRoomDto>>();
const joinByCodeMock = vi.fn<() => Promise<GameRoomDto>>();
const acceptInviteMock = vi.fn<() => Promise<GameRoomDto>>();
const declineInviteMock = vi.fn<() => Promise<void>>();
const playerProfileMock = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<Record<string, unknown>>("react-router-dom");
  return { ...actual, useNavigate: () => navigateMock };
});

vi.mock("@/state/useApp", () => ({
  useSignedInUser: () => ({
    id: "u1",
    name: "Aarushi",
    college: { id: "c1", name: "IIIT Gwalior" },
  }),
}));

vi.mock("@/services", () => ({
  campusGamesService: {
    lobby: () => lobbyMock(),
    createRoom: (...args: unknown[]) => createRoomMock(...(args as [])),
    joinByCode: (...args: unknown[]) => joinByCodeMock(...(args as [])),
    acceptInvite: (...args: unknown[]) => acceptInviteMock(...(args as [])),
    declineInvite: (...args: unknown[]) => declineInviteMock(...(args as [])),
    playerProfile: (...args: unknown[]) => playerProfileMock(...(args as [])),
    quickInvite: vi.fn(),
    joinById: vi.fn(),
  },
  realtime: {
    on: () => () => undefined,
  },
}));

const SAMPLE_LOBBY: GamesLobbyDto = {
  stats: {
    gamesPlayed: 5,
    wins: 3,
    losses: 1,
    draws: 1,
    totalPoints: 420,
    currentStreak: 2,
    bestStreak: 2,
    ludoWins: 2,
    chessWins: 1,
    quizWins: 0,
    wordWins: 0,
    achievements: [
      {
        id: "first_win",
        title: "First Victory",
        description: "Won your first Campus Game",
        icon: "trophy",
        unlockedAt: "2026-12-06T10:00:00Z",
      },
    ],
  },
  activeRoom: {
    roomId: "room-active",
    roomCode: "LUDO42",
    gameType: "ludo",
    status: "playing",
  },
  friendsOnline: [
    {
      person: { publicId: "p-friend", name: "Rohan Sharma", photoUrl: null },
      presence: "online",
      duoId: "duo-1",
    },
  ],
  incomingInvites: [
    {
      id: "inv-1",
      roomId: "room-inv",
      roomCode: "CHSS99",
      gameType: "chess",
      fromPerson: { publicId: "p-friend", name: "Rohan Sharma", photoUrl: null },
      toPerson: { publicId: "p-me", name: "Aarushi", photoUrl: null },
      status: "pending",
      expiresAt: "2026-12-06T12:00:00Z",
      createdAt: "2026-12-06T11:58:00Z",
    },
  ],
  outgoingInvites: [],
  openRooms: [],
  recentMatches: [
    {
      roomId: "room-old",
      gameType: "ludo",
      result: "win",
      score: 140,
      opponents: [{ publicId: "p-friend", name: "Rohan Sharma", photoUrl: null }],
      endedAt: "2026-12-06T09:00:00Z",
    },
  ],
  leaderboard: [
    {
      rank: 1,
      person: { publicId: "p-me", name: "Aarushi", photoUrl: null },
      wins: 3,
      gamesPlayed: 5,
      totalPoints: 420,
      currentStreak: 2,
      isMe: true,
    },
  ],
  myRank: 1,
};

function renderLobby() {
  return render(
    <MemoryRouter initialEntries={["/games"]}>
      <Routes>
        <Route path="/games" element={<Games />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Games Lobby", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    lobbyMock.mockResolvedValue(SAMPLE_LOBBY);
    createRoomMock.mockResolvedValue({
      id: "room-new",
      roomCode: "NEW123",
      gameType: "ludo",
      visibility: "private",
      status: "waiting",
      maxPlayers: 4,
      version: 1,
      hostPublicId: "p-me",
      winnerPublicId: null,
      players: [],
      state: {},
      startedAt: null,
      endedAt: null,
      createdAt: "2026-12-06T10:00:00Z",
      updatedAt: "2026-12-06T10:00:00Z",
    });
    joinByCodeMock.mockResolvedValue({
      id: "room-joined",
      roomCode: "JOIN99",
      gameType: "chess",
      visibility: "private",
      status: "waiting",
      maxPlayers: 2,
      version: 1,
      hostPublicId: "p-friend",
      winnerPublicId: null,
      players: [],
      state: {},
      startedAt: null,
      endedAt: null,
      createdAt: "2026-12-06T10:00:00Z",
      updatedAt: "2026-12-06T10:00:00Z",
    });
  });

  it("renders all four game cards, reconnect banner, invitations, friends, ranks, and stats", async () => {
    renderLobby();

    expect(await screen.findByText("Ludo")).toBeInTheDocument();
    expect(screen.getByText("Chess")).toBeInTheDocument();
    expect(screen.getByText("Quiz Battle")).toBeInTheDocument();
    expect(screen.getByText("Word Battle")).toBeInTheDocument();
    expect(screen.getByText("Rejoin")).toBeInTheDocument();
    expect(screen.getByText("Invitations (1)")).toBeInTheDocument();

    // Switch to Friends tab
    fireEvent.click(screen.getByRole("tab", { name: "Friends" }));
    expect(screen.getAllByText("Rohan Sharma").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Online now")).toBeInTheDocument();

    // Switch to Ranks tab
    fireEvent.click(screen.getByRole("tab", { name: "Ranks" }));
    expect(screen.getByText("Aarushi (You)")).toBeInTheDocument();

    // Switch to History/Stats tab
    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.getByText("First Victory")).toBeInTheDocument();
  });

  it("joins a room by room code", async () => {
    renderLobby();
    await screen.findByText("Ludo");

    fireEvent.change(screen.getByLabelText("Room code"), { target: { value: "join99" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));

    await waitFor(() => {
      expect(joinByCodeMock).toHaveBeenCalledTimes(1);
      expect(navigateMock).toHaveBeenCalledWith("/games/room/room-joined");
    });
  });
});
