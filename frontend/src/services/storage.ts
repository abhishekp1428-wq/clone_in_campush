// The browser storage the app persists into. All access goes through these
// helpers so storage failures (private mode, quota, disabled storage) degrade to
// in-memory state instead of crashing.

/** Changing a key orphans data already saved in users' browsers. */
export const STORAGE_KEYS = {
  appState: "campus_crush_state_v1",
  theme: "campus_crush_theme_v1",
  onboardingDraft: "campus_crush_onboarding_draft_v1",
  /** Campus stories this student has watched here: post id → when it expires. */
  seenStories: "campus_crush_seen_stories_v1",
  /**
   * When this phone last waved away the offer of a newer app: the time it may
   * be offered again. Per device, not per student — it's the phone that holds
   * the old app, whoever is signed in on it.
   */
  updateOfferedAgainAt: "campus_crush_update_offered_again_at_v1",
  /**
   * Finished games whose finish this device has shown (Ruling 31): one key
   * per run, `<this>:<run id>`, holding when it was shown.
   */
  finishSeen: "campus_crush_finish_seen_v1",
  /**
   * When this phone last reloaded itself because a deploy had removed a file its
   * old build asked for (lib/reloadForNewBuild.ts): a second failure soon after
   * is not a stale build, so it doesn't reload again.
   */
  reloadedForNewBuildAt: "campus_crush_reloaded_for_new_build_at_v1",
  /**
   * Whether the last session this phone held was a student with a finished profile:
   * set when one is let in, removed when the session ends. Only a hint, for asking
   * for that profile together with the session; nothing is decided by it.
   */
  finishedStudentHere: "campus_crush_finished_student_here_v1",
} as const;

/**
 * Written by builds before server sign-in: the prototype's on-device "accounts"
 * and the unowned app state and onboarding draft. Nothing proves whose they
 * were, so they are removed rather than handed to whoever signs in next.
 */
const RETIRED_KEYS = [
  "campus_crush_accounts_v1",
  STORAGE_KEYS.appState,
  STORAGE_KEYS.onboardingDraft,
  // Photos kept in the browser before Phase 8 moved them to the server.
  "campus_crush_photos_v1",
  // This device's side of the confessions wall, removed with the feature.
  "campus_crush_confessions_v1",
] as const;

/** Per-student keys retired since: onboarding drafts moved to the server in Phase 7. */
const RETIRED_SCOPED_PREFIXES = [`${STORAGE_KEYS.onboardingDraft}:`] as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** Keys whose data belongs to one signed-in student; each is stored per user id. */
export type UserScopedBase = typeof STORAGE_KEYS.appState | typeof STORAGE_KEYS.seenStories;
export type UserScopedKey = `${UserScopedBase}:${string}`;

/** The key recording that one run's finish was shown on this device. */
export type FinishSeenKey = `${typeof STORAGE_KEYS.finishSeen}:${string}`;

type AnyKey = StorageKey | UserScopedKey | FinishSeenKey;

/** Reads a plain string preference, or undefined when storage is unavailable. */
export function readStoredString(key: StorageKey): string | undefined {
  try {
    return window.localStorage.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Saves a plain string preference; false when storage is unavailable. */
export function writeStoredString(key: StorageKey, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** The key holding `base` for the student with server id `userId`. */
export function userScopedKey(base: UserScopedBase, userId: string): UserScopedKey {
  return `${base}:${userId}`;
}

/** Parsed JSON for `key`, or undefined when it's missing, unreadable or not JSON. */
export function readStoredJson(key: AnyKey): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? undefined : (JSON.parse(raw) as unknown);
  } catch {
    return undefined;
  }
}

/** Saves `value` as JSON; false when storage is full or unavailable. */
export function tryWriteStoredJson(key: AnyKey, value: unknown): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function writeStoredJson(key: AnyKey, value: unknown): void {
  // Storage full or unavailable: the in-memory state stays authoritative.
  tryWriteStoredJson(key, value);
}

export function removeStored(key: AnyKey): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/** Every stored key starting `<base>:`. */
function keysUnder<T extends string>(base: string): T[] {
  const prefix = `${base}:`;
  const keys: T[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(prefix)) keys.push(key as T);
    }
  } catch {
    // Storage unavailable: nothing stored.
  }
  return keys;
}

/** Every stored key for `base`, across all students who used this browser. */
export function userScopedKeys(base: UserScopedBase): UserScopedKey[] {
  return keysUnder<UserScopedKey>(base);
}

export function finishSeenKey(runId: string): FinishSeenKey {
  return `${STORAGE_KEYS.finishSeen}:${runId}`;
}

/** Whether the last session here was a student with a finished profile (a hint, see `STORAGE_KEYS`). */
export function finishedStudentHere(): boolean {
  return readStoredJson(STORAGE_KEYS.finishedStudentHere) === true;
}

/** Notes whether the session just begun (or ended) is a student with a finished profile. */
export function rememberFinishedStudent(finished: boolean): void {
  if (finished) writeStoredJson(STORAGE_KEYS.finishedStudentHere, true);
  else removeStored(STORAGE_KEYS.finishedStudentHere);
}

/** Every run whose finish this device has recorded as shown. */
export function finishSeenKeys(): FinishSeenKey[] {
  return keysUnder<FinishSeenKey>(STORAGE_KEYS.finishSeen);
}

/** Removes data earlier builds kept on the device (see RETIRED_KEYS). */
export function removeRetiredStorage(): void {
  try {
    const stale: string[] = [...RETIRED_KEYS];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && RETIRED_SCOPED_PREFIXES.some((prefix) => key.startsWith(prefix))) stale.push(key);
    }
    for (const key of stale) window.localStorage.removeItem(key);
  } catch {
    // Storage unavailable: nothing to remove.
  }
}

/** "Log out and clear this device": removes every student's saved data from this browser. */
export function removeAllStudentData(): void {
  for (const base of [STORAGE_KEYS.appState, STORAGE_KEYS.seenStories] as const) {
    for (const key of userScopedKeys(base)) removeStored(key);
  }
  for (const key of finishSeenKeys()) removeStored(key);
  removeStored(STORAGE_KEYS.finishedStudentHere);
}
