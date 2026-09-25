// The slice of app state saved to localStorage for each signed-in student
// (keyed by their server user id), plus its defaults and loader. The profile
// and its photos live on the server (Phases 7 and 8), and so do discovery
// preferences, passes and blocks (Phase 9). Fields from earlier builds that no
// longer exist (the local profile and photos, preferences, passes, blocks, the
// last pass, matches, notifications, super-likes, the prototype's account email
// and sign-up draft) are simply ignored.
import { PLAN_IDS, planFor } from "@/config/plans";
import { freshQuota } from "@/lib/likeQuota";
import {
  isOneOf,
  isRecord,
  parseLikeQuota,
  readBoolean,
  readList,
  readOneOf,
  readStringList,
} from "@/lib/parse";
import { parseDuo } from "@/lib/parseDuo";
import {
  readStoredJson,
  removeStored,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";
import type { AppSettings, PlanId } from "@/types";
import {
  DEFAULT_FLAGS,
  initialSocialState,
  type SocialFlags,
  type SocialState,
} from "./social";

export interface PersistedAppState {
  settings: AppSettings;
  plan: PlanId | null;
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

export function initialAppState(now: number): PersistedAppState {
  return {
    settings: DEFAULT_SETTINGS,
    plan: null,
    social: initialSocialState(planFor(null), now),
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

function parseFlags(value: unknown): SocialFlags {
  if (!isRecord(value)) return DEFAULT_FLAGS;
  return {
    discoverIntroSeen: readBoolean(value.discoverIntroSeen, false),
    firstDuoWelcomeSeen: readBoolean(value.firstDuoWelcomeSeen, false),
    firstMatchSeen: readBoolean(value.firstMatchSeen, false),
  };
}

function parseSocial(
  stored: Record<string, unknown>,
  plan: PlanId | null,
  now: number,
): SocialState {
  const value = isRecord(stored.social) ? stored.social : {};
  // Builds before Duos stored a bare `likesRemaining` number next to `plan`.
  const legacyLikes =
    typeof stored.likesRemaining === "number"
      ? { remaining: Math.max(0, Math.floor(stored.likesRemaining)), periodStart: now }
      : null;
  return {
    likedIds: readStringList(value.likedIds),
    likeQuota:
      parseLikeQuota(value.likeQuota) ?? legacyLikes ?? freshQuota(planFor(plan), now),
    duos: readList(value.duos, parseDuo),
    flags: parseFlags(value.flags),
  };
}

const stateKey = (userId: string) => userScopedKey(STORAGE_KEYS.appState, userId);

/** Reads a student's saved state, repairing or defaulting anything malformed. */
export function loadAppState(userId: string, now: number = Date.now()): PersistedAppState {
  return parseAppState(readStoredJson(stateKey(userId)), now);
}

/** Validates a saved state, repairing or defaulting anything malformed. */
export function parseAppState(stored: unknown, now: number): PersistedAppState {
  if (!isRecord(stored)) return initialAppState(now);
  const plan = isOneOf(stored.plan, PLAN_IDS) ? stored.plan : null;
  return {
    settings: parseSettings(stored.settings),
    plan,
    social: parseSocial(stored, plan, now),
  };
}

export function saveAppState(userId: string, state: PersistedAppState): void {
  writeStoredJson(stateKey(userId), state);
}

export function clearAppState(userId: string): void {
  removeStored(stateKey(userId));
}
