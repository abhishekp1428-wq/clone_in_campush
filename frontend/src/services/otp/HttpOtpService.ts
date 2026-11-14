import { api } from "@/services/api";
import type { AuthResultDto, ChallengeResponseDto } from "@/services/api/types";
import type { SignInResult } from "@/services/auth/AuthService";
import type { OtpChallenge, OtpService } from "./OtpService";

/** Converts the server's relative timers to device-clock deadlines (immune to clock skew). */
function toChallenge(dto: ChallengeResponseDto, receivedAt: number): OtpChallenge {
  return {
    challengeId: dto.challengeId,
    email: dto.email,
    expiresAt: receivedAt + dto.expiresInSeconds * 1000,
    resendAvailableAt: receivedAt + dto.resendAfterSeconds * 1000,
    codeSupplied: dto.codeSupplied ?? false,
  };
}

export class HttpOtpService implements OtpService {
  async start(email: string): Promise<OtpChallenge> {
    const dto = await api.post<ChallengeResponseDto>("/v1/auth/email/start", { email });
    return toChallenge(dto, Date.now());
  }

  async resend(challengeId: string): Promise<OtpChallenge> {
    const dto = await api.post<ChallengeResponseDto>("/v1/auth/email/resend", { challengeId });
    return toChallenge(dto, Date.now());
  }

  async verify(challengeId: string, code: string, phone?: string): Promise<SignInResult> {
    return api.post<AuthResultDto>("/v1/auth/email/verify", {
      challengeId,
      code,
      ...(phone ? { phone } : {}),
    });
  }
}
