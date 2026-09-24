// The slice of app state saved to localStorage, plus its defaults and loader.
// Fields from earlier builds that no longer exist (matches, notifications,
// super-likes) are simply ignored; their ids never collide with current profiles.
import { PLAN_IDS, planFor } from "@/config/plans";
import { freshQuota } from "@/lib/likeQuota";
import {
  isOneOf,
  isRecord,
  parseFilters,
  parseLikeQuota,
  parseUserProfile,
  readBoolean,
  readList,
  readNumber,
  readOneOf,
  readString,
  readStringList,
} from "@/lib/parse";
import { parseDuo } from "@/lib/parseDuo";
import {
  readStoredJson,
  removeStored,
  STORAGE_KEYS,
  writeStoredJson,
} from "@/services/storage";
import type {
  AppSettings,
  DiscoveryPreferences,
  PlanId,
  SignupDraft,
  UserProfile,
} from "@/types";
import {
  DEFAULT_FLAGS,
  DEFAULT_PREFERENCES,
  initialSocialState,
  type LastPass,
  type SocialFlags,
  type SocialState,
} from "./social";

export interface PersistedAppState {
  onboardingComplete: boolean;
  currentUser: UserProfile | null;
  settings: AppSettings;
  /** The verified college email of the signed-in student's account, if any. */
  activeAccountEmail: string | null;
  signupDraft: SignupDraft | null;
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

function initialAppState(now: number): PersistedAppState {
  return {
    onboardingComplete: false,
    currentUser: null,
    settings: DEFAULT_SETTINGS,
    activeAccountEmail: null,
    signupDraft: null,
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

function parseSignupDraft(value: unknown): SignupDraft | null {
  if (!isRecord(value)) return null;
  return {
    name: readString(value.name),
    email: readString(value.email),
    photo: typeof value.photo === "string" ? value.photo : null,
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

/** Reads the saved state, repairing or defaulting anything malformed. */
export function loadAppState(now: number = Date.now()): PersistedAppState {
  return parseAppState(readStoredJson(STORAGE_KEYS.appState), now);
}

/**
 * Validates a saved state — this device's, or the progress an account kept
 * when its student logged out — repairing or defaulting anything malformed.
 */
export function parseAppState(stored: unknown, now: number): PersistedAppState {
  if (!isRecord(stored)) return initialAppState(now);
  const plan = isOneOf(stored.plan, PLAN_IDS) ? stored.plan : null;
  return {
    onboardingComplete: readBoolean(stored.onboardingComplete, false),
    currentUser: parseUserProfile(stored.currentUser),
    settings: parseSettings(stored.settings),
    activeAccountEmail:
      typeof stored.activeAccountEmail === "string" ? stored.activeAccountEmail : null,
    signupDraft: parseSignupDraft(stored.signupDraft),
    plan,
    social: parseSocial(stored, plan, now),
  };
}

export function saveAppState(state: PersistedAppState): void {
  writeStoredJson(STORAGE_KEYS.appState, state);
}

export function clearAppState(): void {
  removeStored(STORAGE_KEYS.appState);
}
