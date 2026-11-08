import type { NotificationSettings } from "@/types";

/** The settings the server keeps: they decide what it tells this student, and others. */
export interface ServerSettings {
  /** Reciprocal: off means neither sending nor seeing read receipts. */
  readReceipts: boolean;
  /** Which notifications the server writes for this student. */
  notifications: NotificationSettings;
}

export interface SettingsService {
  get(): Promise<ServerSettings>;
  update(changes: Partial<ServerSettings>): Promise<ServerSettings>;
}
