// Relationship intent ("What brings you here?"): reading ids back into words,
// and bringing older saved answers onto the current ids.
import { INTENT_ORDER, intentCopy } from "@/config/onboarding";
import type { IntentId, IntentValue } from "@/types";

export function isIntentId(value: unknown): value is IntentId {
  return typeof value === "string" && (INTENT_ORDER as readonly string[]).includes(value);
}

export function intentLabel(id: IntentId): string {
  return intentCopy(id).label;
}

/** What "Looking for" says: the intent's label, their own words, or "" if unanswered. */
export function intentDisplay(intention: IntentValue, customIntention: string): string {
  if (intention === "") return "";
  if (intention === "custom") return customIntention.trim();
  return intentLabel(intention);
}

/**
 * Answers saved before intents had ids were stored as their label. These map
 * each old label onto the nearest current intent.
 */
const LEGACY_LABELS: Readonly<Record<string, IntentId>> = {
  "Something meaningful": "something_real",
  Dating: "open_to_seeing_where_it_goes",
  "Something casual": "casual_dating",
  "Friends first": "friends_first",
  "Still figuring it out": "just_exploring",
};

/** An old filter value (a label) or a current id, as an id; null if it's neither. */
export function readIntentFilter(value: string): IntentId | null {
  if (isIntentId(value)) return value;
  return LEGACY_LABELS[value] ?? null;
}
