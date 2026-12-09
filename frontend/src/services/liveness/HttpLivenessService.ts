import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { LivenessService, LivenessSession, LivenessStep } from "./LivenessService";

type SessionDto = components["schemas"]["LivenessSessionResponse"];
type StepDto = components["schemas"]["LivenessStepResponse"];

/** One photo on a slow phone connection. */
const STEP_TIMEOUT_MS = 20_000;

function toSession(dto: SessionDto, receivedAt: number): LivenessSession {
  return {
    id: dto.id,
    provider: dto.provider,
    moves: dto.moves,
    expiresAt: receivedAt + dto.expiresInSeconds * 1000,
  };
}

function toStep(dto: StepDto): LivenessStep {
  if (dto.status === "next" && dto.move && typeof dto.step === "number") {
    return { status: "next", move: dto.move, step: dto.step };
  }
  if (dto.status === "succeeded") return { status: "succeeded" };
  if (dto.status === "next") return { status: "failed", reason: "bad_answer" };
  return { status: dto.status, reason: dto.reason ?? null };
}

export class HttpLivenessService implements LivenessService {
  async startSession(): Promise<LivenessSession> {
    const dto = await api.post<SessionDto>("/v1/verification/liveness/sessions");
    return toSession(dto, Date.now());
  }

  async step(sessionId: string, step: number, photo: string, signal?: AbortSignal): Promise<LivenessStep> {
    const path = `/v1/verification/liveness/sessions/${encodeURIComponent(sessionId)}/steps`;
    return toStep(await api.post<StepDto>(path, { step, photo }, { signal, timeoutMs: STEP_TIMEOUT_MS }));
  }
}
