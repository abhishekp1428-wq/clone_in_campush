import type { IntentValue, RedFlagId } from "./onboarding";
import type { Prompt } from "./profile";

/**
 * The signed-in student's own profile. Onboarding creates it; Edit profile updates it.
 * Its shape matches what earlier builds persisted, so stored profiles keep loading.
 */
export interface UserProfile {
  name: string;
  /** The handle other students find them by, without the "@". */
  username: string;
  age: number;
  /** YYYY-MM-DD. Private; only the age is shown. */
  birthday: string;
  /** Display label, e.g. "Woman", or the student's own description. */
  gender: string;
  selfDescription: string;
  program: string;
  year: string;
  /** "Semester 3", or "" for profiles saved before semesters were asked. */
  semester: string;
  /** Expected graduation year, e.g. "2029". May be "". */
  graduationYear: string;
  college: string;
  /** Where they live now, e.g. "Gwalior". */
  city: string;
  /** Where they stay around campus ("Hostel"…), or "". */
  campusLocation: string;
  /** "What brings you here?" — shown as "Looking for". */
  intention: IntentValue;
  /** Their own words, used when `intention` is "custom". */
  customIntention: string;
  interests: string[];
  vibes: string[];
  campusRhythm: string[];
  /** Private: never shown on their profile or to anyone else. */
  redFlags: RedFlagId[];
  /** Private, like `redFlags`. "" when they didn't write one. */
  customRedFlag: string;
  firstHangout: string[];
  prompts: Prompt[];
  /** The first photo is the main photo. */
  photos: string[];
  bio: string;
  preferences: string[];
  /** 0–100. */
  completeness: number;
  profileComplete: boolean;
  email?: string;
}

/** Details carried from sign-up into onboarding. */
export interface SignupDraft {
  name: string;
  email: string;
  photo: string | null;
}

/**
 * A student's account, keyed by their verified college email. It's opened when
 * sign-up verifies the email, holds their profile once onboarding is done, and
 * keeps everything else when they log out, so logging back in restores it.
 */
export interface AccountSummary {
  name: string;
  email: string;
  photo: string | null;
  profile: UserProfile | null;
  /**
   * What the student had when they last logged out (plan, matches, Duos,
   * settings) as the app saved it, or null. Opaque here: the state layer
   * validates it when it's restored.
   */
  progress: unknown;
  joined: number;
}
