// Discover's queue: who is shown, in what order, and how each card is laid out.
import type { DiscoveryPreferences, DiscoveryProfile, ProfileId } from "@/types";
import { stableHash } from "./hash";
import {
  deriveSharedSignals,
  relevanceScore,
  type ContextTraits,
  type SharedSignal,
} from "./sharedContext";

export interface QueueEntry {
  profile: DiscoveryProfile;
  /** Shared context with the viewer, most useful first. */
  signals: SharedSignal[];
}

function matchesGender(
  profile: DiscoveryProfile,
  genderPref: DiscoveryPreferences["genderPref"],
): boolean {
  if (genderPref === "everyone") return true;
  return genderPref === "women" ? profile.gender === "woman" : profile.gender === "man";
}

const anyOf = (selected: readonly string[], values: readonly string[]) =>
  selected.length === 0 || selected.some((value) => values.includes(value));

/** Whether `profile` passes every non-empty filter group and the "Show me" choice. */
export function matchesPreferences(
  profile: DiscoveryProfile,
  preferences: DiscoveryPreferences,
): boolean {
  const { filters } = preferences;
  return (
    matchesGender(profile, preferences.genderPref) &&
    anyOf(filters.years, [profile.year]) &&
    anyOf(filters.programs, [profile.program]) &&
    anyOf(filters.intentions, [profile.intention]) &&
    anyOf(filters.interests, profile.interests) &&
    anyOf(filters.vibes, profile.vibes) &&
    anyOf(filters.rhythms, profile.campusRhythm)
  );
}

/**
 * People who already like the viewer and are still waiting on an answer: not
 * liked, passed, blocked or matched yet. Only "Show me" narrows it — filters
 * shape the deck, not who's allowed to have liked you.
 */
export function peopleWhoLikeYou(
  profiles: readonly DiscoveryProfile[],
  excluded: ReadonlySet<ProfileId>,
  genderPref: DiscoveryPreferences["genderPref"],
): DiscoveryProfile[] {
  return profiles.filter(
    (profile) => profile.likesUser && !excluded.has(profile.id) && matchesGender(profile, genderPref),
  );
}

interface QueueOptions {
  viewer: ContextTraits | null;
  /** Liked, passed, blocked or matched: never shown again. */
  excluded: ReadonlySet<ProfileId>;
  preferences: DiscoveryPreferences;
  /** Put this profile first (a just-undone pass). */
  frontId?: ProfileId | null;
}

/**
 * The discovery queue, most relevant first. Relevance is the hidden sum of
 * shared-signal weights; ties fall back to a stable per-profile order so the
 * queue never reshuffles while someone is swiping.
 */
export function buildQueue(
  profiles: readonly DiscoveryProfile[],
  { viewer, excluded, preferences, frontId = null }: QueueOptions,
): QueueEntry[] {
  const entries = profiles
    .filter(
      (profile) =>
        !excluded.has(profile.id) && matchesPreferences(profile, preferences),
    )
    .map((profile) => ({
      profile,
      signals: deriveSharedSignals(viewer, profile),
    }));
  const score = new Map(
    entries.map((entry) => [entry.profile.id, relevanceScore(entry.signals)]),
  );
  entries.sort((a, b) => {
    if (a.profile.id === frontId) return -1;
    if (b.profile.id === frontId) return 1;
    return (
      (score.get(b.profile.id) ?? 0) - (score.get(a.profile.id) ?? 0) ||
      stableHash(a.profile.id) - stableHash(b.profile.id)
    );
  });
  return entries;
}

/**
 * Discover cards lead with different content now and then:
 * - photo: the person first (the default)
 * - prompt: one of their prompt answers
 * - shared: what you have in common
 * - gallery: several photos at once
 * The layout is fixed per profile, so a card never changes while you look at it.
 */
export type CardVariant = "photo" | "prompt" | "shared" | "gallery";

const VARIANT_WHEEL: readonly CardVariant[] = [
  "photo",
  "prompt",
  "photo",
  "shared",
  "gallery",
  "photo",
];

export function cardVariantFor(
  profile: DiscoveryProfile,
  signals: readonly SharedSignal[],
): CardVariant {
  const variant =
    VARIANT_WHEEL[stableHash(`card:${profile.id}`) % VARIANT_WHEEL.length] ?? "photo";
  if (variant === "prompt" && profile.prompts.length === 0) return "photo";
  if (variant === "shared" && signals.length < 2) return "photo";
  if (variant === "gallery" && profile.photos.length < 3) return "photo";
  return variant;
}
