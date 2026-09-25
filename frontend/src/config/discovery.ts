// Discovery filter and preference options. They reuse the onboarding answer
// lists, so a filter always means the same thing as the profile field it checks.
import type { DiscoveryFilters, DiscoveryPreferences, GenderPreference } from "@/types";
import {
  CAMPUS_RHYTHMS,
  INTENTS,
  ONBOARDING_INTERESTS,
  ONBOARDING_VIBES,
  PROGRAMS,
  YEARS,
} from "./onboarding";

export const GENDER_PREFERENCE_OPTIONS: readonly {
  value: GenderPreference;
  label: string;
}[] = [
  { value: "women", label: "Women" },
  { value: "men", label: "Men" },
  { value: "everyone", label: "Everyone" },
];

export interface FilterOption {
  /** Stored value; equals the profile field's value. */
  value: string;
  label: string;
}

export interface FilterGroup {
  key: keyof DiscoveryFilters;
  title: string;
  options: readonly FilterOption[];
}

const same = (values: readonly string[]): FilterOption[] =>
  values.map((value) => ({ value, label: value }));

/** Short year labels for chips ("1st" rather than "1st year"). */
const YEAR_LABELS: Readonly<Record<string, string>> = {
  "1st year": "1st",
  "2nd year": "2nd",
  "3rd year": "3rd",
  "4th year": "4th",
};

export const FILTER_GROUPS: readonly FilterGroup[] = [
  {
    key: "years",
    title: "Year",
    options: YEARS.map((value) => ({ value, label: YEAR_LABELS[value] ?? value })),
  },
  { key: "programs", title: "Program", options: same(PROGRAMS) },
  {
    key: "intentions",
    title: "What they're looking for",
    options: INTENTS.map(({ id, label }) => ({ value: id, label })),
  },
  { key: "interests", title: "Interests", options: same(ONBOARDING_INTERESTS) },
  { key: "vibes", title: "Vibe", options: same(ONBOARDING_VIBES) },
  { key: "rhythms", title: "Campus rhythm", options: same(CAMPUS_RHYTHMS) },
];

export const EMPTY_FILTERS: DiscoveryFilters = {
  years: [],
  programs: [],
  intentions: [],
  interests: [],
  vibes: [],
  rhythms: [],
};

/** Until the student's saved preferences arrive (and for someone who never set any). */
export const DEFAULT_PREFERENCES: DiscoveryPreferences = {
  genderPref: "everyone",
  filters: EMPTY_FILTERS,
};

/** Number of selected filter values across all groups. */
export function activeFilterCount(filters: DiscoveryFilters): number {
  return FILTER_GROUPS.reduce((sum, group) => sum + filters[group.key].length, 0);
}
