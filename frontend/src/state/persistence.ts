// The slice of app state saved to localStorage for each signed-in student
// (keyed by their server user id), plus its defaults and loader. The profile
// itself lives on the server (Phase 7); only its photos stay on the device
// until Phase 8. Fields from earlier builds that no longer exist (the local
// profile, matches, notifications, super-likes, the prototype's account email
// and sign-up draft) are simply ignored.
import { PLAN_IDS, planFor } from "@/config/plans";
import { freshQuota } from "@/lib/likeQuota";
import {
  isOneOf,
  isRecord,
  parseFilters,
  parseLikeQuota,
  readBoolean,
  readList,
  readNumber,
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
import type { AppSettings, DiscoveryPreferences, PlanId } from "@/types";
import {
  DEFAULT_FLAGS,
  DEFAULT_PREFERENCES,
  initialSocialState,
  type LastPass,
  type SocialFlags,
  type SocialState,
} from "./social";

export interface PersistedAppState {
  /** Profile photos chosen on this device (they move to the server in Phase 8). */
  profilePhotos: string[];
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
    profilePhotos: [],
    settings: DEFAULT_SETTINGS,
    plan: null,
    social: initialSocialState(planFor(null), now),
  };
}

function parsePreferences(value: unknown): DiscoveryPreferences {
  if (!isRecord(value)) return DEFAULT_PREFERENCES;
  return {
    genderPref: readOneOf(
      value.genderPref,
      ["men", "women", "everyone"],
      DEFAULT_PREFERENCES.genderPref,
    ),
    filters: parseFilters(value.filters),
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

function parseLastPass(value: unknown): LastPass | null {
  if (!isRecord(value) || typeof value.profileId !== "string") return null;
  return { profileId: value.profileId, at: readNumber(value.at, 0) };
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
    preferences: parsePreferences(value.preferences),
    likedIds: readStringList(value.likedIds),
    passedIds: readStringList(value.passedIds),
    blockedIds: readStringList(value.blockedIds),
    lastPass: parseLastPass(value.lastPass),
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
  // Builds before Phase 7 kept the photos inside a local profile.
  const legacyProfile = isRecord(stored.currentUser) ? stored.currentUser : {};
  return {
    profilePhotos: readStringList(stored.profilePhotos ?? legacyProfile.photos),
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
