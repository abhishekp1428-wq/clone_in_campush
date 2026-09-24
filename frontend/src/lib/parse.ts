// Runtime parsers for data read back from localStorage. Stored JSON is untrusted:
// it may come from an older build, be hand-edited, or be corrupted. Each parser
// returns a well-formed domain value, defaulting or dropping whatever doesn't fit,
// so bad storage can never crash rendering.
import { CAMPUS_CITY, COLLEGE_NAME } from "@/config/campus";
import type { DiscoveryFilters, IntentId, LikeQuota, Prompt, UserProfile } from "@/types";
import { readIntent, readIntentFilter } from "./intent";
import { isRedFlagId } from "./onboarding";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isOneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): value is T {
  return allowed.some((option) => option === value);
}

export const isString = (value: unknown): value is string => typeof value === "string";
export const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export const readString = (value: unknown, fallback = ""): string =>
  isString(value) ? value : fallback;

export const readNumber = (value: unknown, fallback: number): number =>
  isFiniteNumber(value) ? value : fallback;

export const readBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

export const readOneOf = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (isOneOf(value, allowed) ? value : fallback);

export const readStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter(isString) : [];

export const readNullableNumber = (value: unknown): number | null =>
  isFiniteNumber(value) ? value : null;

/** Parses each item of an array, keeping only the ones that parse. */
export function readList<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): T[] {
  if (!Array.isArray(value)) return [];
  const items: T[] = [];
  for (const raw of value) {
    const item = parseItem(raw);
    if (item !== null) items.push(item);
  }
  return items;
}

export function parsePrompt(value: unknown): Prompt | null {
  if (!isRecord(value) || !isString(value.q) || !isString(value.a)) return null;
  return { q: value.q, a: value.a };
}

/** A stored profile needs at least a name; every other field falls back to a default. */
export function parseUserProfile(value: unknown): UserProfile | null {
  if (!isRecord(value) || !isString(value.name)) return null;
  const profile: UserProfile = {
    name: value.name,
    // Profiles saved before usernames, semesters and graduation years were
    // asked for simply don't have them; the screens treat "" as "not set".
    username: readString(value.username),
    // Onboarding stores 18 when an age can't be computed; mirror that.
    age: readNumber(value.age, 18),
    birthday: readString(value.birthday),
    gender: readString(value.gender),
    selfDescription: readString(value.selfDescription),
    program: readString(value.program),
    year: readString(value.year),
    semester: readString(value.semester),
    graduationYear: readString(value.graduationYear),
    college: readString(value.college),
    city: readCity(value.city, value.college),
    campusLocation: readString(value.campusLocation),
    // Older builds stored the intent's label ("Something meaningful"); this
    // brings it onto the current ids, or keeps unknown text as their own words.
    ...readIntent(value.intention, value.customIntention),
    interests: readStringList(value.interests),
    vibes: readStringList(value.vibes),
    campusRhythm: readStringList(value.campusRhythm),
    redFlags: readStringList(value.redFlags).filter(isRedFlagId),
    customRedFlag: readString(value.customRedFlag),
    firstHangout: readStringList(value.firstHangout),
    prompts: readList(value.prompts, parsePrompt),
    photos: readStringList(value.photos),
    bio: readString(value.bio),
    preferences: readStringList(value.preferences),
    // The profile screen has always shown 70% when no score was stored.
    completeness: readNumber(value.completeness, 70),
    profileComplete: readBoolean(value.profileComplete, false),
  };
  if (isString(value.email)) profile.email = value.email;
  return profile;
}

/**
 * Early builds filled `city` with the college's name as a placeholder; that
 * never meant where someone lives, so it reads as the campus city instead.
 */
function readCity(city: unknown, college: unknown): string {
  const value = readString(city);
  return value === "" || value === college || value === COLLEGE_NAME ? CAMPUS_CITY : value;
}

export function parseFilters(value: unknown): DiscoveryFilters {
  const record = isRecord(value) ? value : {};
  const intentions: IntentId[] = [];
  for (const raw of readStringList(record.intentions)) {
    const id = readIntentFilter(raw);
    if (id && !intentions.includes(id)) intentions.push(id);
  }
  return {
    years: readStringList(record.years),
    programs: readStringList(record.programs),
    intentions,
    interests: readStringList(record.interests),
    vibes: readStringList(record.vibes),
    rhythms: readStringList(record.rhythms),
  };
}

export function parseLikeQuota(value: unknown): LikeQuota | null {
  if (!isRecord(value) || !isFiniteNumber(value.remaining)) return null;
  return {
    remaining: Math.max(0, Math.floor(value.remaining)),
    periodStart: readNumber(value.periodStart, 0),
  };
}
