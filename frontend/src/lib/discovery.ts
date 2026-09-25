// How each Discover card is laid out. Who is in the deck, in what order and what
// two students share all come from the server (services/discovery).
import type { SharedSignal } from "./sharedContext";
import type { DiscoveryProfile } from "@/types";
import { stableHash } from "./hash";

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
