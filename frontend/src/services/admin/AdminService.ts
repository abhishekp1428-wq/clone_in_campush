/**
 * The operator console's side of the admin API.
 *
 * Kept behind an interface like every other service, so the console's screens
 * depend on this contract rather than on fetch calls. Nothing here is derived
 * on the device: the role, the queue, the held content and the audit trail are
 * all the server's answers.
 */
import type { components } from "@/services/api/schema.gen";

type Schemas = components["schemas"];

export type AdminRole = Schemas["AdminRole"];
export type CaseStatus = Schemas["CaseStatus"];
export type ModerationAction = Schemas["ModerationActionKind"];
export type ReportSubject = Schemas["ReportSubject"];

export type AdminAccount = Schemas["AdminMeOut"];
export type ModerationCase = Schemas["CaseSummaryOut"];
export type ModerationCaseDetail = Schemas["CaseDetailOut"];
export type AdminUserSummary = Schemas["UserSummaryOut"];
export type AuditEntry = Schemas["AuditLogOut"];

/** What each role is allowed to do, mirroring the server's own checks (D11). */
export const ROLE_ABILITIES = {
  support: { readQueue: true, decide: false, removeContent: false, manageAdmins: false },
  moderator: { readQueue: true, decide: true, removeContent: true, manageAdmins: false },
  admin: { readQueue: true, decide: true, removeContent: true, manageAdmins: true },
} as const satisfies Record<AdminRole, Record<string, boolean>>;

export interface AdminService {
  /** Signs in with the account's address and the code from its authenticator. */
  signIn(email: string, code: string): Promise<AdminAccount>;
  /** The signed-in operator, or null when the console has no live session. */
  current(signal?: AbortSignal): Promise<AdminAccount | null>;
  signOut(): Promise<void>;

  cases(params?: {
    status?: CaseStatus;
    subjectType?: ReportSubject;
    limit?: number;
  }): Promise<ModerationCase[]>;
  case(caseId: string): Promise<ModerationCaseDetail>;
  decide(
    caseId: string,
    decision: { action: ModerationAction; reason: string; contentRef?: string },
  ): Promise<void>;
  removeContent(input: {
    subjectType: "photo" | "message" | "post";
    subjectId: string;
    reason: string;
  }): Promise<void>;

  user(userId: string): Promise<AdminUserSummary>;
  actOnUser(
    userId: string,
    action: { action: "suspend" | "ban" | "restore"; reason: string },
  ): Promise<void>;

  grantPlan(input: {
    userId: string;
    planId: string;
    days: number;
    reason: string;
  }): Promise<void>;
  /**
   * Ends the student's operator-granted plans. `includePaid` ends a plan they
   * paid for too; that is normally refunded at Razorpay instead, which ends it.
   */
  revokePlan(input: { userId: string; reason: string; includePaid: boolean }): Promise<void>;

  auditLog(params?: { targetType?: string; limit?: number }): Promise<AuditEntry[]>;
  /** College IDs and library cards waiting for an operator, oldest first. */
  idChecks(): Promise<IdCheckReview[]>;
  /** Answers one; the photograph is deleted either way. */
  decideIdCheck(checkId: string, approve: boolean, reason: string): Promise<void>;
}

/** One college ID or library card waiting for an operator. */
export interface IdCheckReview {
  id: string;
  userId: string;
  kind: "college_id" | "library_card";
  /** Signed and short-lived; null once the decision is made and the image gone. */
  photoUrl: string | null;
  collegeName: string | null;
  studentName: string | null;
  /** ISO 8601, like the other admin screens use. */
  submittedAt: string;
}
