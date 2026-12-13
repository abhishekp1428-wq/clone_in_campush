import { toActivitySummary } from "@/services/activities/HttpActivityService";
import { PLAN_IDS } from "@/config/plans";
import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import { toCard } from "@/services/discovery/HttpDiscoveryService";
import { toConversation } from "@/services/chat/HttpChatService";
import { toMemberState } from "@/services/duos/HttpDuoService";
import type { LikeQuota, PlanId } from "@/types";
import type { LikeResult, LikeSource, LikesService, ServerMatch } from "./LikesService";

type Schemas = components["schemas"];
type QuotaDto = Schemas["LikeQuotaOut"];

const isPlanId = (value: string): value is PlanId => (PLAN_IDS as readonly string[]).includes(value);

export function toQuota(dto: QuotaDto): LikeQuota {
  return {
    planId: isPlanId(dto.planId) ? dto.planId : "free",
    allowance: dto.allowance,
    used: dto.used,
    remaining: dto.remaining,
    bonus: dto.bonus,
    refills: dto.refills,
    periodStart: Date.parse(dto.periodStart),
    periodEnd: Date.parse(dto.periodEnd),
    messageCharLimit: dto.messageCharLimit ?? null,
  };
}

export class HttpLikesService implements LikesService {
  async like(id: string, source: LikeSource = "deck"): Promise<LikeResult> {
    // One key per tap: the client's own retries (timeouts, dropped responses)
    // resend it, and the server answers them all with the first result.
    const result = await api.post<Schemas["LikeResult"]>("/v1/likes", source === "pick" ? { profileId: id, source } : { profileId: id }, {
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
    return toQuota(await api.get<QuotaDto>("/v1/me/like-quota"));
  }

  async matches(onPage: (page: ServerMatch[]) => void): Promise<void> {
    // Every page, each handed over as it arrives: the first one can be on screen
    // while the rest are read. It's the caller's to know when the last has come
    // (this resolves then): a match missing from the list would end its Duo.
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : "";
      const page: Schemas["MatchesOut"] = await api.get<Schemas["MatchesOut"]>(`/v1/matches${query}`);
      onPage(
        page.items.map((item) => ({
          matchId: item.matchId,
          createdAt: Date.parse(item.createdAt),
          version: item.version,
          me: toMemberState(item.me),
          conversation: toConversation(item.conversation),
          activity: toActivitySummary(item.activity),
          card: item.card ? toCard(item.card) : null,
          partnerDeleted: item.partnerDeleted ?? false,
          partnerProfileId: item.card ? item.card.profile.id : (item.partnerProfileId ?? ""),
        })),
      );
      cursor = page.nextCursor;
    }
    while (cursor !== null);
  }

  async unmatch(matchId: string): Promise<void> {
    await api.post<undefined>(`/v1/matches/${matchId}/unmatch`, undefined, {
      idempotencyKey: crypto.randomUUID(),
      retries: 2,
    });
  }
}
