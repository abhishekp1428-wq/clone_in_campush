import type { components } from "@/services/api/schema.gen";

type Schemas = components["schemas"];

export type CampusGameType = Schemas["CreateRoomIn"]["gameType"];
export type RoomVisibility = NonNullable<Schemas["CreateRoomIn"]["visibility"]>;
export type GameRoomDto = Schemas["GameRoomOut"];
export type GamePlayerDto = Schemas["GamePlayerOut"];
export type GameInviteDto = Schemas["CampusGameInviteOut"];
export type GamesLobbyDto = Schemas["GamesLobbyOut"];
export type FriendOnlineDto = Schemas["FriendOnlineOut"];
export type LeaderboardEntryDto = Schemas["LeaderboardEntryOut"];
export type PlayerGameProfileDto = Schemas["PlayerGameProfileOut"];
export type GameStatsDto = Schemas["GameStatsOut"];
export type RecentMatchDto = Schemas["RecentMatchOut"];
export type OpenRoomSummaryDto = Schemas["OpenRoomSummaryOut"];

export interface LudoPlayerState {
  publicId: string;
  seat: number;
  color: "red" | "green" | "yellow" | "blue";
  tokens: [number, number, number, number];
  forfeited: boolean;
  finishedCount: number;
}

export interface LudoState {
  players: LudoPlayerState[];
  turnIndex: number;
  phase: "roll" | "move" | "finished";
  dice: number | null;
  consecutiveSixes: number;
  legalMoves: number[];
  winnerPublicId: string | null;
  lastEvent: string;
  turnNumber: number;
}

export interface ChessState {
  players: { w: string; b: string };
  board: (string | null)[][];
  turn: "w" | "b";
  castling: Record<string, boolean>;
  enPassant: string | null;
  halfmoveClock: number;
  fullmoveNumber: number;
  legalMoves: Record<string, string[]>;
  inCheck: boolean;
  status: "playing" | "checkmate" | "stalemate" | "draw" | "resigned";
  winnerPublicId: string | null;
  drawOfferedBy: string | null;
  captured: { w: string[]; b: string[] };
  moveHistory: Array<{
    from: string;
    to: string;
    piece: string;
    captured: string | null;
    notation: string;
  }>;
  lastMove: { from: string; to: string; piece: string; captured: string | null } | null;
  lastEvent: string;
}

export interface QuizState {
  players: string[];
  round: number;
  totalRounds: number;
  phase: "question" | "reveal" | "finished";
  roundStartedAt: string;
  roundDeadlineAt: string;
  scores: Record<string, number>;
  currentQuestion: {
    id: string;
    category: string;
    prompt: string;
    options: string[];
  } | null;
  myAnswer: number | null;
  opponentAnswered: boolean;
  roundHistory: Array<{
    round: number;
    questionId: string;
    prompt: string;
    options: string[];
    correctIndex: number;
    playerResults: Record<string, { choice: number | null; points: number; correct: boolean }>;
  }>;
  winnerPublicId: string | null;
  lastEvent: string;
}

export interface WordBattleState {
  players: string[];
  round: number;
  totalRounds: number;
  phase: "playing" | "round_end" | "finished";
  rack: string[];
  roundStartedAt: string;
  roundDeadlineAt: string;
  scores: Record<string, number>;
  myWords: Array<{ word: string; points: number }>;
  submissionCounts: Record<string, number>;
  allRounds: Array<{
    round: number;
    rack: string[];
    submissions: Record<string, Array<{ word: string; points: number }>>;
  }>;
  winnerPublicId: string | null;
  lastEvent: string;
}

export interface CampusGamesService {
  lobby(signal?: AbortSignal): Promise<GamesLobbyDto>;
  createRoom(input: {
    gameType: CampusGameType;
    visibility?: RoomVisibility;
    maxPlayers?: number;
    invitePublicId?: string;
  }): Promise<GameRoomDto>;
  joinByCode(roomCode: string): Promise<GameRoomDto>;
  joinById(roomId: string): Promise<GameRoomDto>;
  room(roomId: string, signal?: AbortSignal): Promise<GameRoomDto>;
  start(roomId: string): Promise<GameRoomDto>;
  action(roomId: string, action: string, payload?: Record<string, unknown>): Promise<GameRoomDto>;
  leave(roomId: string): Promise<void>;
  sendInvite(roomId: string, toPublicId: string): Promise<GameInviteDto>;
  quickInvite(gameType: CampusGameType, toPublicId: string): Promise<GameRoomDto>;
  acceptInvite(inviteId: string): Promise<GameRoomDto>;
  declineInvite(inviteId: string): Promise<void>;
  playerProfile(publicId: string, signal?: AbortSignal): Promise<PlayerGameProfileDto>;
}
