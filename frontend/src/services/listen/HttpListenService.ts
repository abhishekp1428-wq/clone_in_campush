import { api } from "@/services/api";
import type {
  ListenCommandInput,
  ListenRoom,
  ListenSearchResult,
  ListenService,
  ListenTrackStream,
} from "./ListenService";

export class HttpListenService implements ListenService {
  async searchTracks(
    query: string,
    limit = 12,
    signal?: AbortSignal,
  ): Promise<ListenSearchResult> {
    const params = new URLSearchParams({ q: query.trim(), limit: String(limit) });
    return api.get<ListenSearchResult>(`/v1/listen/tracks/search?${params.toString()}`, {
      signal,
    });
  }

  async getTrackStream(trackId: string, signal?: AbortSignal): Promise<ListenTrackStream> {
    return api.get<ListenTrackStream>(
      `/v1/listen/tracks/${encodeURIComponent(trackId)}/stream`,
      { signal },
    );
  }

  async createRoom(trackId?: string | null): Promise<ListenRoom> {
    return api.post<ListenRoom>("/v1/listen/rooms", trackId ? { trackId } : {});
  }

  async joinRoom(roomCode: string): Promise<ListenRoom> {
    return api.post<ListenRoom>("/v1/listen/rooms/join", {
      roomCode: roomCode.trim().toUpperCase(),
    });
  }

  async getRoom(roomId: string, signal?: AbortSignal): Promise<ListenRoom> {
    return api.get<ListenRoom>(`/v1/listen/rooms/${encodeURIComponent(roomId)}`, { signal });
  }

  async command(roomId: string, input: ListenCommandInput): Promise<ListenRoom> {
    return api.post<ListenRoom>(
      `/v1/listen/rooms/${encodeURIComponent(roomId)}/command`,
      input,
    );
  }

  async transferController(roomId: string, controllerUserId: string): Promise<ListenRoom> {
    return api.post<ListenRoom>(
      `/v1/listen/rooms/${encodeURIComponent(roomId)}/controller`,
      { controllerUserId },
    );
  }

  async leaveRoom(roomId: string): Promise<void> {
    await api.post(`/v1/listen/rooms/${encodeURIComponent(roomId)}/leave`);
  }
}
