import { api } from "@/services/api";
import type { AuthResultDto, SessionResponseDto } from "@/services/api/types";
import type { AuthService, SessionUser, SignInResult } from "./AuthService";

/** App start-up waits on this check, so it gives up sooner than other requests. */
const SESSION_CHECK = { timeoutMs: 5_000, retries: 1 } as const;

export class HttpAuthService implements AuthService {
  async currentSession(signal?: AbortSignal): Promise<SessionUser | null> {
    const session = await api.get<SessionResponseDto>("/v1/auth/session", {
      signal,
      ...SESSION_CHECK,
    });
    return session.authenticated && session.user ? session.user : null;
  }

  async signInWithGoogle(credential: string): Promise<SignInResult> {
    return api.post<AuthResultDto>("/v1/auth/google", { credential });
  }

  async logOut(): Promise<void> {
    await api.post<undefined>("/v1/auth/logout");
  }

  async deleteAccount(confirm: string): Promise<void> {
    // Never retried: a second attempt after a dropped response would be refused
    // as signed out, which is true but unhelpful to read.
    await api.post<undefined>("/v1/me/delete", { confirm });
  }
}
