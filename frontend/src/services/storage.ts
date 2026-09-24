// The browser storage the prototype persists into. All access goes through these
// helpers so storage failures (private mode, quota, disabled storage) degrade to
// in-memory state instead of crashing.

/** Changing a key orphans data already saved in users' browsers. */
export const STORAGE_KEYS = {
  appState: "campus_crush_state_v1",
  accounts: "campus_crush_accounts_v1",
  onboardingDraft: "campus_crush_onboarding_draft_v1",
  /** Photos uploaded from this device, kept apart so the app state stays small. */
  photos: "campus_crush_photos_v1",
  /** This device's side of the confessions wall: its posts, loves and reports. */
  confessions: "campus_crush_confessions_v1",
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** Parsed JSON for `key`, or undefined when it's missing, unreadable or not JSON. */
export function readStoredJson(key: StorageKey): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

/** Saves `value` as JSON; false when storage is full or unavailable. */
export function tryWriteStoredJson(key: StorageKey, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function writeStoredJson(key: StorageKey, value: unknown): void {
  // Storage full or unavailable: the in-memory state stays authoritative.
  tryWriteStoredJson(key, value);
}

export function removeStored(key: StorageKey): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}
