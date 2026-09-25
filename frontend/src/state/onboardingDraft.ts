// The in-progress onboarding answers, saved per student so a refresh resumes
// the questions.
import { TOTAL_STEPS } from "@/config/onboarding";
import { readIntent } from "@/lib/intent";
import { isRedFlagId } from "@/lib/onboarding";
import {
  isOneOf,
  isRecord,
  parsePrompt,
  readNumber,
  readStringList,
} from "@/lib/parse";
import {
  readStoredJson,
  removeStored,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";
import type {
  IdentityValue,
  OnboardingData,
  OnboardingDraft,
  OnboardingDraftPhase,
} from "@/types";

/** A loaded draft. Only answers that were stored validly are present in `data`. */
export interface StoredOnboardingDraft {
  phase: OnboardingDraftPhase;
  stepIndex: number;
  data: Partial<OnboardingData>;
}

const TEXT_FIELDS = [
  "name",
  "username",
  "dobDay",
  "dobMonth",
  "dobYear",
  "selfDescription",
  "college",
  "program",
  "year",
  "semester",
  "graduationYear",
  "city",
  "campusLocation",
  "customRedFlag",
  "bio",
] as const satisfies readonly (keyof OnboardingData)[];

const LIST_FIELDS = [
  "interests",
  "vibes",
  "campusRhythm",
  "firstHangout",
  "photos",
] as const satisfies readonly (keyof OnboardingData)[];

const IDENTITY_VALUES: readonly (IdentityValue | "")[] = [
  "",
  "woman",
  "man",
  "non-binary",
  "self-describe",
  "private",
];

function parseDraftData(value: unknown): Partial<OnboardingData> {
  if (!isRecord(value)) return {};
  const data: Partial<OnboardingData> = {};
  for (const field of TEXT_FIELDS) {
    const raw = value[field];
    if (typeof raw === "string") data[field] = raw;
  }
  for (const field of LIST_FIELDS) {
    if (Array.isArray(value[field])) data[field] = readStringList(value[field]);
  }
  const prompt1 = parsePrompt(value.prompt1);
  if (prompt1) data.prompt1 = prompt1;
  const prompt2 = parsePrompt(value.prompt2);
  if (prompt2) data.prompt2 = prompt2;
  if (isOneOf(value.gender, IDENTITY_VALUES)) data.gender = value.gender;
  if ("intention" in value || "customIntention" in value) {
    // A draft from before intents had ids holds a label; this reads either.
    const { intention, customIntention } = readIntent(value.intention, value.customIntention);
    data.intention = intention;
    data.customIntention = customIntention;
  }
  if (Array.isArray(value.redFlags)) {
    data.redFlags = readStringList(value.redFlags).filter(isRedFlagId);
  }
  return data;
}

const draftKey = (userId: string) => userScopedKey(STORAGE_KEYS.onboardingDraft, userId);

export function loadOnboardingDraft(userId: string): StoredOnboardingDraft | null {
  const stored = readStoredJson(draftKey(userId));
  if (!isRecord(stored)) return null;
  const stepIndex = Math.trunc(readNumber(stored.stepIndex, 0));
  return {
    phase: stored.phase === "question" ? "question" : "intro",
    stepIndex: Math.min(Math.max(stepIndex, 0), TOTAL_STEPS - 1),
    data: parseDraftData(stored.data),
  };
}

export function saveOnboardingDraft(userId: string, draft: OnboardingDraft): void {
  writeStoredJson(draftKey(userId), draft);
}

export function clearOnboardingDraft(userId: string): void {
  removeStored(draftKey(userId));
}
