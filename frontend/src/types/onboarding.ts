import type { ProfilePhoto, Prompt } from "./profile";

export type OnboardingStepKey =
  | "name"
  | "dob"
  | "gender"
  | "study"
  | "based"
  | "intention"
  | "interests"
  | "vibes"
  | "rhythm"
  | "redFlags"
  | "hangout"
  | "prompt1"
  | "prompt2"
  | "photos"
  | "bio"
  | "preview";

export interface OnboardingStep {
  key: OnboardingStepKey;
  title: string;
  support: string;
}

export type IdentityValue =
  | "woman"
  | "man"
  | "non-binary"
  | "self-describe"
  | "private";

/**
 * "What brings you here?" — relationship intent. Stored as these ids; the words
 * people see live in config/onboarding.ts, so copy can change without a
 * migration. It's context for a profile, never a filter on who sees whom.
 */
export type IntentId =
  | "something_real"
  | "slow_burn"
  | "talking_stage"
  | "friends_first"
  | "study_buddy_maybe_more"
  | "casual_dating"
  | "open_to_seeing_where_it_goes"
  | "just_exploring";

/** An intent answer: one of ours, "custom" (their own words, kept alongside), or "" (unanswered). */
export type IntentValue = IntentId | "custom" | "";

/**
 * "What's a red flag for you?" — behaviours someone doesn't want to deal with.
 * Private to them: collected and kept, never shown to anyone else.
 */
export type RedFlagId =
  | "doesnt_respect_boundaries"
  | "hot_and_cold"
  | "never_takes_accountability"
  | "one_sided_effort"
  | "too_controlling"
  | "puts_others_down"
  | "flaky"
  | "constant_negativity"
  | "small_lies"
  | "rushes_everything";

/** Answers collected by the onboarding questions (the resumable draft). */
export interface OnboardingData {
  name: string;
  /** The handle other students find them by, without the "@". */
  username: string;
  dobDay: string;
  dobMonth: string;
  dobYear: string;
  gender: IdentityValue | "";
  selfDescription: string;
  college: string;
  program: string;
  year: string;
  /** "Semester 3". Offered to match the chosen year. */
  semester: string;
  /** The year they expect to graduate, e.g. "2029". */
  graduationYear: string;
  /** Where they live now, e.g. "Gwalior". */
  city: string;
  /** Where they stay around campus ("Hostel", "Day scholar"…). Optional: "". */
  campusLocation: string;
  intention: IntentValue;
  /** Their own words when `intention` is "custom"; kept if they switch away and back. */
  customIntention: string;
  interests: string[];
  vibes: string[];
  campusRhythm: string[];
  /** Private. */
  redFlags: RedFlagId[];
  /** Private. A red flag in their own words, or "". Counts toward the limit. */
  customRedFlag: string;
  firstHangout: string[];
  prompt1: Prompt;
  prompt2: Prompt;
  /** Processed on the server, in order; the first is the main photo. */
  photos: ProfilePhoto[];
  bio: string;
}

export type OnboardingMultiSelectField =
  | "interests"
  | "vibes"
  | "campusRhythm"
  | "firstHangout";

export type OnboardingPromptField = "prompt1" | "prompt2";

/** Only these phases are persisted, so a refresh resumes the questions. */
export type OnboardingDraftPhase = "intro" | "question";

export interface OnboardingDraft {
  phase: OnboardingDraftPhase;
  stepIndex: number;
  data: OnboardingData;
}

/** What the profile preview card renders. */
export interface ProfilePreviewModel {
  name: string;
  username: string;
  age: number | null;
  program: string;
  year: string;
  semester: string;
  graduationYear: string;
  college: string;
  city: string;
  campusLocation: string;
  /** What "Looking for" says: an intent's label, or their own words. */
  lookingFor: string;
  /** `lookingFor` is their own words (shown as a quote, not a chip). */
  lookingForIsCustom: boolean;
  bio: string;
  interests: string[];
  vibes: string[];
  campusRhythm: string[];
  firstHangout: string[];
  prompts: Prompt[];
  photos: string[];
}
