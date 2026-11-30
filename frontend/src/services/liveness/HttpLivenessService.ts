import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { LivenessOutcome, LivenessService, LivenessSession } from "./LivenessService";

type SessionDto = components["schemas"]["LivenessSessionResponse"];
type ResultDto = components["schemas"]["LivenessResultResponse"];

/** Four photos on a slow phone connection. */
const DECIDE_TIMEOUT_MS = 45_000;

function toSession(dto: SessionDto, receivedAt: number): LivenessSession {
  return {
    id: dto.id,
    provider: dto.provider,
    challenges: dto.challenges,
    expiresAt: receivedAt + dto.expiresInSeconds * 1000,
  };
}

function toOutcome(dto: ResultDto): LivenessOutcome {
  if (dto.status === "succeeded") return { status: "succeeded" };
  return { status: dto.status, reason: dto.reason ?? null };
}

export class HttpLivenessService implements LivenessService {
  async startSession(): Promise<LivenessSession> {
    const dto = await api.post<SessionDto>("/v1/verification/liveness/sessions");
    return toSession(dto, Date.now());
  }

  async decide(sessionId: string, photos: string[], signal?: AbortSignal): Promise<LivenessOutcome> {
    const path = `/v1/verification/liveness/sessions/${encodeURIComponent(sessionId)}/result`;
    return toOutcome(await api.post<ResultDto>(path, { photos }, { signal, timeoutMs: DECIDE_TIMEOUT_MS }));
  }
}
