import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { LivenessOutcome, LivenessService, LivenessSession } from "./LivenessService";

type SessionDto = components["schemas"]["LivenessSessionResponse"];
type ResultDto = components["schemas"]["LivenessResultResponse"];

/** How long to keep asking while the provider finishes its analysis. */
const MAX_WAIT_ATTEMPTS = 15;
const DEFAULT_WAIT_MS = 1000;

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });

function toSession(dto: SessionDto, receivedAt: number): LivenessSession {
  return {
    id: dto.id,
    provider: dto.provider,
    providerSessionId: dto.providerSessionId,
    region: dto.region ?? null,
    credentials: dto.credentials
      ? {
          accessKeyId: dto.credentials.accessKeyId,
          secretAccessKey: dto.credentials.secretAccessKey,
          sessionToken: dto.credentials.sessionToken,
          expiration: new Date(dto.credentials.expiration),
        }
      : null,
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

  async decide(sessionId: string, signal?: AbortSignal): Promise<LivenessOutcome> {
    const path = `/v1/verification/liveness/sessions/${encodeURIComponent(sessionId)}/result`;
    for (let attempt = 1; ; attempt++) {
      try {
        return toOutcome(await api.post<ResultDto>(path, undefined, { signal }));
      } catch (error) {
        const stillProcessing = isApiError(error) && error.code === "liveness_in_progress";
        if (!stillProcessing || attempt >= MAX_WAIT_ATTEMPTS) throw error;
        await wait((error.retryAfter ?? 1) * 1000 || DEFAULT_WAIT_MS, signal);
      }
    }
  }
}
