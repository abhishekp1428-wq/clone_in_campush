import { api } from "@/services/api";
import type {
  CampusGamesService,
  CampusGameType,
  GameInviteDto,
  GameRoomDto,
  GamesLobbyDto,
  PlayerGameProfileDto,
  RoomVisibility,
} from "./CampusGamesService";

export class HttpCampusGamesService implements CampusGamesService {
  async lobby(signal?: AbortSignal): Promise<GamesLobbyDto> {
    return api.get<GamesLobbyDto>("/v1/games/lobby", { signal });
  }

  async createRoom(input: {
    gameType: CampusGameType;
    visibility?: RoomVisibility;
    maxPlayers?: number;
    invitePublicId?: string;
  }): Promise<GameRoomDto> {
    return api.post<GameRoomDto>("/v1/games/rooms", {
      gameType: input.gameType,
      visibility: input.visibility ?? "private",
      maxPlayers: input.maxPlayers ?? 2,
      invitePublicId: input.invitePublicId ?? null,
    });
  }

  async joinByCode(roomCode: string): Promise<GameRoomDto> {
    return api.post<GameRoomDto>("/v1/games/rooms/join", { roomCode });
  }

  async joinById(roomId: string): Promise<GameRoomDto> {
    return api.post<GameRoomDto>(`/v1/games/rooms/${encodeURIComponent(roomId)}/join`);
  }

  async room(roomId: string, signal?: AbortSignal): Promise<GameRoomDto> {
    return api.get<GameRoomDto>(`/v1/games/rooms/${encodeURIComponent(roomId)}`, { signal });
  }

  async start(roomId: string): Promise<GameRoomDto> {
    return api.post<GameRoomDto>(`/v1/games/rooms/${encodeURIComponent(roomId)}/start`);
  }

  async action(
    roomId: string,
    action: string,
    payload: Record<string, unknown> = {},
  ): Promise<GameRoomDto> {
    return api.post<GameRoomDto>(`/v1/games/rooms/${encodeURIComponent(roomId)}/action`, {
      action,
      payload,
    });
  }

  async leave(roomId: string): Promise<void> {
    await api.post(`/v1/games/rooms/${encodeURIComponent(roomId)}/leave`);
  }

  async sendInvite(roomId: string, toPublicId: string): Promise<GameInviteDto> {
    return api.post<GameInviteDto>("/v1/games/invites", { roomId, toPublicId });
  }

  async quickInvite(gameType: CampusGameType, toPublicId: string): Promise<GameRoomDto> {
    return api.post<GameRoomDto>("/v1/games/invites/quick", { gameType, toPublicId });
  }

  async acceptInvite(inviteId: string): Promise<GameRoomDto> {
    return api.post<GameRoomDto>(`/v1/games/invites/${encodeURIComponent(inviteId)}/accept`);
  }

  async declineInvite(inviteId: string): Promise<void> {
    await api.post(`/v1/games/invites/${encodeURIComponent(inviteId)}/decline`);
  }

  async playerProfile(publicId: string, signal?: AbortSignal): Promise<PlayerGameProfileDto> {
    return api.get<PlayerGameProfileDto>(
      `/v1/games/players/${encodeURIComponent(publicId)}`,
      { signal },
    );
  }
}
