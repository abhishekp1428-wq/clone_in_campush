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
  /**
   * What a student's approved college ID or library card says (the admin role
   * only; every look is recorded in the audit trail). 404 `student_record_not_found`
   * when they have no approved card.
   */
  studentRecord(userId: string): Promise<StudentRecord>;
  /** A student's payments and refunds (every operator role). */
  payments(userId: string): Promise<AdminPayment[]>;
  /**
   * Refunds a paid order in full and ends what it bought (the admin role only;
   * recorded in the audit trail with `reason`). Resolves with the student's
   * payments as they now stand. 503 `refund_not_sent` when Razorpay didn't take
   * it yet (it is retried automatically).
   */
  refund(orderId: string, reason: string): Promise<AdminPayment[]>;
}

/** The details read off a student's approved card. */
export type StudentRecord = Schemas["StudentRecordOut"];
/** One payment of a student's, as the console shows it. */
export type AdminPayment = Schemas["AdminPaymentOut"];
