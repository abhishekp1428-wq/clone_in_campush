import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameRoomDto } from "@/services";
import GameRoom from "./GameRoom";

const roomMock = vi.fn<() => Promise<GameRoomDto>>();
const actionMock = vi.fn<(...args: unknown[]) => Promise<GameRoomDto>>();
const startMock = vi.fn<() => Promise<GameRoomDto>>();

vi.mock("@/services", () => ({
  campusGamesService: {
    room: () => roomMock(),
    action: (...args: unknown[]) => actionMock(...args),
    start: () => startMock(),
    leave: vi.fn(async () => undefined),
    lobby: vi.fn(async () => ({ friendsOnline: [] })),
    createRoom: vi.fn(),
    sendInvite: vi.fn(),
  },
  realtime: {
    status: "open",
    onStatus: () => () => undefined,
    on: () => () => undefined,
  },
}));

function renderRoom(roomId = "room-1") {
  return render(
    <MemoryRouter initialEntries={[`/games/room/${roomId}`]}>
      <Routes>
        <Route path="/games/room/:roomId" element={<GameRoom />} />
        <Route path="/games" element={<p>Lobby</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("GameRoom", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders a live Ludo board and triggers server roll action", async () => {
    const ludoRoom: GameRoomDto = {
      id: "room-1",
      roomCode: "LUDO42",
      gameType: "ludo",
      visibility: "private",
      status: "playing",
      maxPlayers: 2,
      version: 2,
      hostPublicId: "p-me",
      winnerPublicId: null,
      players: [
        {
          publicId: "p-me",
          name: "Aarushi",
          photoUrl: null,
          seat: 0,
          score: 0,
          result: null,
          connected: true,
          isMe: true,
          isHost: true,
        },
        {
          publicId: "p-opp",
          name: "Rohan",
          photoUrl: null,
          seat: 1,
          score: 0,
          result: null,
          connected: true,
          isMe: false,
          isHost: false,
        },
      ],
      state: {
        players: [
          {
            publicId: "p-me",
            seat: 0,
            color: "red",
            tokens: [-1, -1, -1, -1],
            forfeited: false,
            finishedCount: 0,
          },
          {
            publicId: "p-opp",
            seat: 1,
            color: "yellow",
            tokens: [-1, -1, -1, -1],
            forfeited: false,
            finishedCount: 0,
          },
        ],
        turnIndex: 0,
        phase: "roll",
        dice: null,
        consecutiveSixes: 0,
        legalMoves: [],
        winnerPublicId: null,
        lastEvent: "Match started! Roll the dice.",
        turnNumber: 1,
      },
      startedAt: "2026-12-06T10:00:00Z",
      endedAt: null,
      createdAt: "2026-12-06T10:00:00Z",
      updatedAt: "2026-12-06T10:00:00Z",
    };

    roomMock.mockResolvedValue(ludoRoom);
    actionMock.mockResolvedValue({
      ...ludoRoom,
      version: 3,
      state: {
        ...ludoRoom.state,
        phase: "move",
        dice: 6,
        legalMoves: [0, 1, 2, 3],
        lastEvent: "Red rolled a 6!",
      },
    });

    renderRoom();
    expect(await screen.findByText("Your turn — roll the dice!")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Roll Dice" }));
    await waitFor(() => {
      expect(actionMock).toHaveBeenCalledWith("room-1", "roll", {});
      expect(screen.getByText("Select a glowing token to move")).toBeInTheDocument();
    });
  });

  it("renders finished match completion screen", async () => {
    roomMock.mockResolvedValue({
      id: "room-2",
      roomCode: "CHSS99",
      gameType: "chess",
      visibility: "private",
      status: "finished",
      maxPlayers: 2,
      version: 10,
      hostPublicId: "p-me",
      winnerPublicId: "p-me",
      players: [
        {
          publicId: "p-me",
          name: "Aarushi",
          photoUrl: null,
          seat: 0,
          score: 120,
          result: "win",
          connected: true,
          isMe: true,
          isHost: true,
        },
        {
          publicId: "p-opp",
          name: "Rohan",
          photoUrl: null,
          seat: 1,
          score: 10,
          result: "loss",
          connected: true,
          isMe: false,
          isHost: false,
        },
      ],
      state: { status: "checkmate" },
      startedAt: "2026-12-06T10:00:00Z",
      endedAt: "2026-12-06T10:05:00Z",
      createdAt: "2026-12-06T10:00:00Z",
      updatedAt: "2026-12-06T10:05:00Z",
    });

    renderRoom("room-2");
    expect(await screen.findByText("Victory!")).toBeInTheDocument();
    expect(screen.getByText("120 pts")).toBeInTheDocument();
  });
});
