// The slice of app state saved to localStorage for each signed-in student
// (keyed by their server user id), plus its defaults and loader. The profile
// and its photos live on the server (Phases 7 and 8), and so do discovery
// preferences, passes and blocks (Phase 9), likes, the quota, the plan and
// matches (Phase 10). Fields from earlier builds that no longer exist (the local
// profile and photos, preferences, passes, blocks, the last pass, likes, the
// quota, the chosen plan, notifications, super-likes, the prototype's account
// email and sign-up draft) are simply ignored.
import {
  isRecord,
  readBoolean,
  readList,
  readOneOf,
} from "@/lib/parse";
import { parseDuo, SEALED_DUO } from "@/lib/parseDuo";
import {
  readStoredJson,
  removeStored,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";
import type { AppSettings } from "@/types";
import {
  DEFAULT_FLAGS,
  initialSocialState,
  type SocialFlags,
  type SocialState,
} from "./social";

export interface PersistedAppState {
  settings: AppSettings;
  social: SocialState;
}

export const DEFAULT_SETTINGS: AppSettings = {
  appearance: "light",
  notifications: {
    matches: true,
    messages: true,
    likes: true,
    suggestions: false,
  },
  readReceipts: true,
  incognito: false,
};

export function initialAppState(): PersistedAppState {
  return {
    settings: DEFAULT_SETTINGS,
    social: initialSocialState(),
  };
}

function parseSettings(value: unknown): AppSettings {
  if (!isRecord(value)) return DEFAULT_SETTINGS;
  const defaults = DEFAULT_SETTINGS.notifications;
  const notifications = isRecord(value.notifications) ? value.notifications : {};
  return {
    appearance: readOneOf(value.appearance, ["light", "dark"], "light"),
    notifications: {
      matches: readBoolean(notifications.matches, defaults.matches),
      messages: readBoolean(notifications.messages, defaults.messages),
      likes: readBoolean(notifications.likes, defaults.likes),
      suggestions: readBoolean(notifications.suggestions, defaults.suggestions),
    },
    readReceipts: readBoolean(value.readReceipts, DEFAULT_SETTINGS.readReceipts),
    incognito: readBoolean(value.incognito, DEFAULT_SETTINGS.incognito),
  };
}

function parseFlags(value: unknown, choseAPlan: boolean): SocialFlags {
  if (!isRecord(value)) return { ...DEFAULT_FLAGS, planStepDone: choseAPlan };
  return {
    // Builds before Phase 10 kept the chosen plan itself; choosing one was the step.
    planStepDone: readBoolean(value.planStepDone, choseAPlan),
    discoverIntroSeen: readBoolean(value.discoverIntroSeen, false),
    firstDuoWelcomeSeen: readBoolean(value.firstDuoWelcomeSeen, false),
    firstMatchSeen: readBoolean(value.firstMatchSeen, false),
  };
}

function parseSocial(stored: Record<string, unknown>): SocialState {
  const value = isRecord(stored.social) ? stored.social : {};
  return {
    duos: readList(value.duos, parseDuo),
    flags: parseFlags(value.flags, typeof stored.plan === "string"),
  };
}

const stateKey = (userId: string) => userScopedKey(STORAGE_KEYS.appState, userId);

/** Whether the last session here was a student with a finished profile (a hint, see `STORAGE_KEYS`). */
export function finishedStudentHere(): boolean {
  return readStoredJson(STORAGE_KEYS.finishedStudentHere) === true;
}

/** Notes whether the session just begun (or ended) is a student with a finished profile. */
export function rememberFinishedStudent(finished: boolean): void {
  if (finished) writeStoredJson(STORAGE_KEYS.finishedStudentHere, true);
  else removeStored(STORAGE_KEYS.finishedStudentHere);
}

/** Reads a student's saved state, repairing or defaulting anything malformed. */
export function loadAppState(userId: string): PersistedAppState {
  return parseAppState(readStoredJson(stateKey(userId)));
}

/** Validates a saved state, repairing or defaulting anything malformed. */
export function parseAppState(stored: unknown): PersistedAppState {
  if (!isRecord(stored)) return initialAppState();
  return {
    settings: parseSettings(stored.settings),
    social: parseSocial(stored),
  };
}

export function saveAppState(userId: string, state: PersistedAppState): void {
  // The conversation, the activities and the rooms are the server's (and
  // private): never written to the device, except its own choice of subtitles.
  // The mark says nothing saved here was simulated.
  const duos = state.social.duos.map((duo) => ({
    ...duo,
    messages: [],
    conversation: undefined,
    runs: [],
    activity: undefined,
    music: undefined,
    movie: { subtitles: duo.movie.subtitles },
    invitations: [],
    [SEALED_DUO]: true,
  }));
  writeStoredJson(stateKey(userId), { ...state, social: { ...state.social, duos } });
}
