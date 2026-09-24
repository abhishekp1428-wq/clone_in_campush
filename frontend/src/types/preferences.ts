import type { IntentId } from "./onboarding";

export type GenderPreference = "men" | "women" | "everyone";

/**
 * Campus-native discovery filters. Within a group any selected value matches;
 * across groups every non-empty group must match. Empty means "anyone".
 * Only ever chosen by the viewer: nobody's own answers hide them from anyone.
 */
export interface DiscoveryFilters {
  years: string[];
  programs: string[];
  intentions: IntentId[];
  interests: string[];
  vibes: string[];
  rhythms: string[];
}

/** Who Discover shows, edited in the filter sheet and on the Preferences page. */
export interface DiscoveryPreferences {
  genderPref: GenderPreference;
  filters: DiscoveryFilters;
}

export type Appearance = "light" | "dark";

export interface NotificationSettings {
  matches: boolean;
  messages: boolean;
  likes: boolean;
  suggestions: boolean;
}

export interface AppSettings {
  appearance: Appearance;
  notifications: NotificationSettings;
  readReceipts: boolean;
  incognito: boolean;
}
