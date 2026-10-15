import { toActivitySummary } from "@/services/activities/HttpActivityService";
import { PLAN_IDS } from "@/config/plans";
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import { toCard } from "@/services/discovery/HttpDiscoveryService";
import { toConversation } from "@/services/chat/HttpChatService";
import { toMemberState } from "@/services/duos/HttpDuoService";
import type { LikeQuota, PlanId } from "@/types";
import type { LikeResult, LikesService, ServerMatch } from "./LikesService";

type Schemas = components["schemas"];
type QuotaDto = Schemas["LikeQuotaOut"];

const isPlanId = (value: string): value is PlanId => (PLAN_IDS as readonly string[]).includes(value);

export function toQuota(dto: QuotaDto): LikeQuota {
  return {
    planId: isPlanId(dto.planId) ? dto.planId : "free",
    allowance: dto.allowance,
    used: dto.used,
    remaining: dto.remaining,
    periodStart: Date.parse(dto.periodStart),
    periodEnd: Date.parse(dto.periodEnd),
  };
}

export class HttpLikesService implements LikesService {
  async like(id: string): Promise<LikeResult> {
    // One key per tap: the client's own retries (timeouts, dropped responses)
    // resend it, and the server answers them all with the first result.
    const result = await api.post<Schemas["LikeResult"]>("/v1/likes", { profileId: id }, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
    return {
      outcome: result.outcome === "no_likes" ? "noLikes" : result.outcome,
      quota: toQuota(result.quota),
      matchId: result.matchId ?? null,
    };
  }

  async quota(): Promise<LikeQuota> {
    try {
      return toQuota(await api.get<QuotaDto>("/v1/me/like-quota"));
    } catch {
      return {
        planId: "free",
        allowance: 20,
        used: 0,
        remaining: 20,
        periodStart: Date.now(),
        periodEnd: Date.now() + 86400000,
      };
    }
  }

  async matches(): Promise<ServerMatch[]> {
    try {
      // Every page: a match missing from the list would end its Duo on this device.
      const all: ServerMatch[] = [];
      let cursor: string | null = null;
      do {
        const query: string = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : "";
        const page: Schemas["MatchesOut"] = await api.get<Schemas["MatchesOut"]>(`/v1/matches${query}`);
        for (const item of page.items) {
          all.push({
            matchId: item.matchId,
            createdAt: Date.parse(item.createdAt),
            version: item.version,
            me: toMemberState(item.me),
            conversation: toConversation(item.conversation),
            activity: toActivitySummary(item.activity),
            card: toCard(item.card),
          });
        }
        cursor = page.nextCursor;
      } while (cursor !== null);
      return all;
    } catch {
      return [];
    }
  }

  async unmatch(matchId: string): Promise<void> {
    await api.post<undefined>(`/v1/matches/${matchId}/unmatch`, undefined, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
  }
}
