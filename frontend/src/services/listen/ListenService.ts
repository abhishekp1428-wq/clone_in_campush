import type {
  ListenParticipantDto,
  ListenPlaybackDto,
  ListenRoomDto,
  ListenTrackDto,
} from "@/services/realtime/RealtimeClient";

export type ListenTrack = ListenTrackDto;
export type ListenParticipant = ListenParticipantDto;
export type ListenPlayback = ListenPlaybackDto;
export type ListenRoom = ListenRoomDto;

export interface ListenSearchResult {
  tracks: ListenTrack[];
  localPrototypeOnly: boolean;
  licensingNote: string;
}

export interface ListenTrackStream {
  trackId: string;
  url: string;
  format: "hls" | "mp3";
  expiresAt: string | null;
  isPreviewOnly: boolean;
}

export type ListenCommandInput =
  | { action: "set_track"; trackId: string; expectedVersion?: number }
  | { action: "play"; positionMs?: number; expectedVersion?: number }
  | { action: "pause"; positionMs?: number; expectedVersion?: number }
  | { action: "seek"; positionMs: number; expectedVersion?: number };

export interface ListenService {
  searchTracks(query: string, limit?: number, signal?: AbortSignal): Promise<ListenSearchResult>;
  getTrackStream(trackId: string, signal?: AbortSignal): Promise<ListenTrackStream>;
  createRoom(trackId?: string | null): Promise<ListenRoom>;
  joinRoom(roomCode: string): Promise<ListenRoom>;
  getRoom(roomId: string, signal?: AbortSignal): Promise<ListenRoom>;
  command(roomId: string, input: ListenCommandInput): Promise<ListenRoom>;
  transferController(roomId: string, controllerUserId: string): Promise<ListenRoom>;
  leaveRoom(roomId: string): Promise<void>;
}
