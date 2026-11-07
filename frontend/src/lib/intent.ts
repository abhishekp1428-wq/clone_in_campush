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

