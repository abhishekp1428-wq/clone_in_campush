/**
 * The admin console against the real `/v1/admin` API.
 *
 * Sign-in sets an httpOnly, short-idle session cookie, which the shared client
 * already sends (`credentials: "include"`), so the token never has to be kept
 * in the page — nothing readable by script, nothing left in storage after the
 * operator closes the tab.
 */
import { api, ApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type {
  AdminAccount,
  AdminService,
  AdminUserSummary,
  AuditEntry,
  CaseStatus,
  IdCheckReview,
  ModerationAction,
  ModerationCase,
  ModerationCaseDetail,
  ReportSubject,
} from "./AdminService";

type Schemas = components["schemas"];

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const rendered = search.toString();
  return rendered ? `?${rendered}` : "";
}

export class HttpAdminService implements AdminService {
  async signIn(email: string, code: string): Promise<AdminAccount> {
    const body: Schemas["AdminLoginIn"] = { email, code };
    await api.post<Schemas["AdminLoginOut"]>("/v1/admin/auth/login", body);
    // Read the account back through the session the login just established, so
    // the console shows the role the server will actually enforce rather than
    // one inferred from the sign-in response.
    const account = await this.current();
    if (account === null) {
      throw new Error("Signed in, but the console session did not take.");
    }
    return account;
  }

  async current(signal?: AbortSignal): Promise<AdminAccount | null> {
    try {
      return await api.get<Schemas["AdminMeOut"]>("/v1/admin/me", { signal });
    } catch (error) {
      // No session, or it has idled out: the console shows its sign-in screen.
      // A 401 without the API's problem body is the password prompt in front of
      // the console, refused (deploy/Caddyfile): not "signed out", so it isn't
      // answered with a sign-in form. Anything else belongs on screen too.
      if (error instanceof ApiError && error.status === 401 && error.code !== "http_error") {
        return null;
      }
      throw error;
    }
  }

  async signOut(): Promise<void> {
    await api.post<void>("/v1/admin/auth/logout");
  }

  async cases(params?: {
    status?: CaseStatus;
    subjectType?: ReportSubject;
    limit?: number;
  }): Promise<ModerationCase[]> {
    return api.get<ModerationCase[]>(
      `/v1/admin/cases${query({
        status: params?.status,
        subjectType: params?.subjectType,
        limit: params?.limit,
      })}`,
    );
  }

  async case(caseId: string): Promise<ModerationCaseDetail> {
    return api.get<ModerationCaseDetail>(`/v1/admin/cases/${encodeURIComponent(caseId)}`);
  }

  async decide(
    caseId: string,
    decision: { action: ModerationAction; reason: string; contentRef?: string },
  ): Promise<void> {
    const body: Schemas["CaseActionIn"] = {
      action: decision.action,
      reason: decision.reason,
      contentRef: decision.contentRef ?? null,
    };
    await api.post<void>(`/v1/admin/cases/${encodeURIComponent(caseId)}/action`, body);
  }

  async removeContent(input: {
    subjectType: "photo" | "message" | "post";
    subjectId: string;
    reason: string;
  }): Promise<void> {
    const body: Schemas["ContentRemoveIn"] = {
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      reason: input.reason,
    };
    await api.post<void>("/v1/admin/content/remove", body);
  }

  async user(userId: string): Promise<AdminUserSummary> {
    return api.get<AdminUserSummary>(`/v1/admin/users/${encodeURIComponent(userId)}`);
  }

  async actOnUser(
    userId: string,
    action: { action: "suspend" | "ban" | "restore"; reason: string },
  ): Promise<void> {
    const body: Schemas["UserActionIn"] = action;
    await api.post<void>(`/v1/admin/users/${encodeURIComponent(userId)}/action`, body);
  }

  async grantPlan(input: {
    userId: string;
    planId: string;
    days: number;
    reason: string;
  }): Promise<void> {
    const body: Schemas["GrantEntitlementIn"] = input;
    await api.post<void>("/v1/admin/entitlements/grant", body);
  }

  async revokePlan(input: {
    userId: string;
    reason: string;
    includePaid: boolean;
  }): Promise<void> {
    const body: Schemas["RevokeEntitlementIn"] = input;
    await api.post<void>("/v1/admin/entitlements/revoke", body);
  }

  async auditLog(params?: { targetType?: string; limit?: number }): Promise<AuditEntry[]> {
    return api.get<AuditEntry[]>(
      `/v1/admin/audit-logs${query({
        targetType: params?.targetType,
        limit: params?.limit,
      })}`,
    );
  }

  /** Cards waiting to be checked, oldest first. */
  async idChecks(): Promise<IdCheckReview[]> {
    const dto = await api.get<Schemas["IdCheckReviewOut"][]>("/v1/admin/id-checks");
    return dto.map((item) => ({
      id: item.id,
      userId: item.userId,
      kind: item.kind,
      photoUrl: item.photoUrl ?? null,
      collegeName: item.collegeName ?? null,
      studentName: item.studentName ?? null,
      submittedAt: item.submittedAt,
    }));
  }

  /** Answers one. Either way the photograph is deleted. */
  async decideIdCheck(checkId: string, approve: boolean, reason: string): Promise<void> {
    const body: Schemas["IdCheckDecision"] = { approve, reason };
    await api.post<undefined>(`/v1/admin/id-checks/${encodeURIComponent(checkId)}`, body);
  }
}
