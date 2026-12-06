/** The one admin service instance the console's screens use. */
import { HttpAdminService } from "@/services/admin/HttpAdminService";

export const adminService = new HttpAdminService();

export { ROLE_ABILITIES } from "@/services/admin/AdminService";
export type {
  AdminAccount,
  AdminPayment,
  AdminRole,
  AdminUserSummary,
  AuditEntry,
  CaseStatus,
  ModerationAction,
  ModerationCase,
  ModerationCaseDetail,
  ReportSubject,
  StudentRecord,
} from "@/services/admin/AdminService";
