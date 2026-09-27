/** The settings the server keeps (Phase 13: read receipts; the rest follow in Phase 18). */
export interface ServerSettings {
  /** Reciprocal: off means neither sending nor seeing read receipts. */
  readReceipts: boolean;
}

export interface SettingsService {
  get(): Promise<ServerSettings>;
  update(changes: Partial<ServerSettings>): Promise<ServerSettings>;
}
