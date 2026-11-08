import { api } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { CheckIn, EngagementService, InviteSummary } from "./EngagementService";

type Schemas = components["schemas"];

export function toInvite(dto: Schemas["InviteOut"]): InviteSummary {
  return {
    code: dto.code,
    friendsJoined: dto.friendsJoined,
    swapsEarned: dto.swapsEarned,
    redeemUntil: dto.redeemUntil ? Date.parse(dto.redeemUntil) : null,
    joinBonus: dto.joinBonus,
    crushBonus: dto.crushBonus,
    crushPlusBonus: dto.crushPlusBonus,
    monthlyLimit: dto.monthlyLimit,
  };
}

export class HttpEngagementService implements EngagementService {
  async invite(): Promise<InviteSummary> {
    return toInvite(await api.get<Schemas["InviteOut"]>("/v1/me/invite"));
  }

  async redeem(code: string): Promise<number> {
    // Not retried: a retry after a dropped response would be refused as
    // "already used", which is true but not what the student needs to read.
    const body: Schemas["RedeemIn"] = { code };
    return (await api.post<Schemas["RedeemOut"]>("/v1/me/invite/redeem", body)).bonus;
  }

  async checkIn(): Promise<CheckIn> {
    const dto = await api.post<Schemas["CheckInOut"]>("/v1/me/check-in");
    return {
      streakDays: dto.streakDays,
      rewarded: dto.rewarded,
      daysToReward: dto.daysToReward,
      rewardsLeftThisMonth: dto.rewardsLeftThisMonth,
    };
  }
}
