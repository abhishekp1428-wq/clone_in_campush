import { toActivitySummary } from "@/services/activities/HttpActivityService";
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { ReportReason } from "@/services/discovery/DiscoveryService";
import { toConversation } from "@/services/chat/HttpChatService";
import { toCard } from "@/services/discovery/HttpDiscoveryService";
import { isActivityKind } from "@/config/activities";
import type { AfterDark, DuoGames, DuoId } from "@/types";
import type { DuoMemberState, DuoService, DuoSnapshot, MomentsPage } from "./DuoService";

type Schemas = components["schemas"];

const time = (value: string | null | undefined): number | null =>
  value ? Date.parse(value) : null;

export function toMemberState(dto: Schemas["DuoMemberState"]): DuoMemberState {
  return {
    lastSeenAt: time(dto.lastSeenAt),
    momentsSeenAt: time(dto.momentsSeenAt),
    muted: dto.muted,
  };
}

/** The server's games summary (keyed by snake_case kind; missing = none played). */
export function toGames(dto: Schemas["DuoSnapshot"]["games"] | undefined): DuoGames {
  const games: DuoGames = {};
  for (const [kind, summary] of Object.entries(dto ?? {})) {
    if (!isActivityKind(kind)) continue;
    games[kind] = {
      played: summary.played,
      last: summary.last
        ? {
            winner: summary.last.winner,
            summary: summary.last.summary,
            score: summary.last.score
              ? { mine: summary.last.score.mine, theirs: summary.last.score.theirs }
              : null,
            at: Date.parse(summary.last.at),
          }
        : null,
    };
  }
  return games;
}

/** Both switches; a server that didn't send them (one deployed before them) means off. */
export function toAfterDark(dto: Schemas["AfterDarkOut"] | undefined): AfterDark {
  return { mine: dto?.mine === true, theirs: dto?.theirs === true };
}

export class HttpDuoService implements DuoService {
  async get(duoId: DuoId, signal?: AbortSignal): Promise<DuoSnapshot> {
    const dto = await api.get<Schemas["DuoSnapshot"]>(`/v1/duos/${encodeURIComponent(duoId)}`, {
      signal,
    });
    return {
      id: dto.id,
      createdAt: Date.parse(dto.createdAt),
      version: dto.version,
      partner: toCard(dto.partner),
      me: toMemberState(dto.me),
      conversation: toConversation(dto.conversation),
      activity: toActivitySummary(dto.activity),
      games: toGames(dto.games),
      savedPlanRunId: dto.savedPlanRunId ?? null,
      afterDark: toAfterDark(dto.afterDark),
    };
  }

  async moments(
    duoId: DuoId,
    params?: {
      before?: string;
      beforeId?: string;
      limit?: number;
      signal?: AbortSignal;
    },
  ): Promise<MomentsPage> {
    const search = new URLSearchParams();
    if (params?.before) search.set("before", params.before);
    if (params?.beforeId) search.set("beforeId", params.beforeId);
    if (params?.limit) search.set("limit", String(params.limit));
    const query = search.toString();
    const dto = await api.get<Schemas["SharedMomentsPage"]>(
      `/v1/duos/${encodeURIComponent(duoId)}/moments${query ? `?${query}` : ""}`,
      { signal: params?.signal },
    );
    return {
      items: dto.items.map((item) => ({
        id: item.id,
        kind: item.kind,
        sourceKey: item.sourceKey,
        runId: item.runId ?? null,
        createdAt: Date.parse(item.createdAt),
      })),
      nextBefore: dto.nextBefore ?? null,
      nextBeforeId: dto.nextBeforeId ?? null,
    };
  }

  async markSeen(duoId: DuoId, seen: { duo?: boolean; moments?: boolean }): Promise<DuoMemberState> {
    const body: Schemas["DuoSeen"] = { duo: seen.duo ?? false, moments: seen.moments ?? false };
    // Both requests set a value, so resending is harmless: the key only marks them
    // safe to retry (the server stamps "seen" with its own clock).
    const dto = await api.post<Schemas["DuoMemberState"]>(
      `/v1/duos/${encodeURIComponent(duoId)}/seen`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 1 },
    );
    return toMemberState(dto);
  }

  async setMuted(duoId: DuoId, muted: boolean): Promise<DuoMemberState> {
    const body: Schemas["DuoMemberSettings"] = { muted };
    const dto = await api.patch<Schemas["DuoMemberState"]>(
      `/v1/duos/${encodeURIComponent(duoId)}/member-settings`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 2 },
    );
    return toMemberState(dto);
  }

  async setAfterDark(duoId: DuoId, on: boolean): Promise<AfterDark> {
    const body: Schemas["AfterDarkIn"] = { on };
    // Setting a value, so a resend is harmless.
    const dto = await api.put<Schemas["AfterDarkOut"]>(
      `/v1/duos/${encodeURIComponent(duoId)}/after-dark`,
      body,
      { idempotencyKey: crypto.randomUUID(), retries: 2 },
    );
    return toAfterDark(dto);
  }

  async report(duoId: DuoId, reason: ReportReason, detail: string): Promise<void> {
    const body: Schemas["ReportCreate"] = {
      subjectType: "duo",
      subjectId: duoId,
      reason,
      detail: detail.trim(),
    };
    await api.post<undefined>("/v1/reports", body);
  }
}
