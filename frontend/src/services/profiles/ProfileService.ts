import type { components } from "@/services/api/schema.gen";
import type { OnboardingData, OnboardingDraftPhase, Prompt } from "@/types";

/** The signed-in student's own profile, as the server returns it. */
export type OwnProfile = components["schemas"]["OwnProfileResponse"];

/** Where the student is in onboarding. The server keeps it; the app autosaves. */
export interface OnboardingProgress {
  phase: OnboardingDraftPhase;
  stepIndex: number;
  /** Answers so far (without photos, which are the profile's photos on the server, and without the college, which is the verified one). */
  data: Omit<OnboardingData, "photos" | "college">;
  /** False when nothing was saved yet: then `data` holds no answers at all. */
  saved: boolean;
  completed: boolean;
}

/** Edit profile: only the fields being changed. */
export interface ProfileChanges {
  name?: string;
  username?: string;
  program?: string;
  year?: string;
  semester?: string;
  graduationYear?: string;
  city?: string;
  campusLocation?: string;
  intention?: OwnProfile["intention"];
  customIntention?: string;
  interests?: string[];
  vibes?: string[];
  campusRhythm?: string[];
  firstHangout?: string[];
  prompts?: Prompt[];
  bio?: string;
}

/**
 * The student's own profile and onboarding, server-backed. Failures are
 * ApiErrors: `profile_invalid` (with `fields`), `profile_not_found`,
 * `onboarding_already_completed`, `profile_version_conflict`, `username_taken`.
 */
export interface ProfileService {
  getOnboarding(): Promise<OnboardingProgress>;
  saveOnboarding(progress: {
    phase: OnboardingDraftPhase;
    stepIndex: number;
    data: OnboardingData;
  }): Promise<void>;
  completeOnboarding(data: OnboardingData): Promise<OwnProfile>;
  /** Null when the student hasn't finished onboarding. */
  getOwnProfile(): Promise<OwnProfile | null>;
  /** `version` is the one read; a newer one on the server gives `profile_version_conflict`. */
  updateOwnProfile(version: number, changes: ProfileChanges): Promise<OwnProfile>;
}
