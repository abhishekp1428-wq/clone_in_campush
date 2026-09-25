import type { IntentId } from "./onboarding";

export type ProfileId = string;

/**
 * One of the student's own processed photos, from the server. The URLs are
 * signed and expire; the app re-reads the profile before they do.
 */
export interface ProfilePhoto {
  id: string;
  url: string;
  thumbnailUrl: string;
  width: number;
  height: number;
}

/** A question/answer pair shown on a profile ("My ideal Sunday is…"). */
export interface Prompt {
  q: string;
  a: string;
}

/**
 * Another student, as shown in Discover, the Match Moment and Duo. Uses the same
 * vocabulary as the viewer's own onboarding answers (see config/onboarding.ts),
 * so shared context can be derived by comparing the two.
 */
export interface DiscoveryProfile {
  id: ProfileId;
  name: string;
  /** Their handle, without the "@". Confessions show this instead of the name. */
  username: string;
  age: number;
  /** Used only by the "Show me" preference. */
  gender: "woman" | "man";
  program: string;
  year: string;
  college: string;
  city: string;
  /** Where they stay around campus ("Hostel"…), or "". */
  campusLocation: string;
  bio: string;
  prompts: Prompt[];
  /** The first photo is the main photo. */
  photos: string[];
  interests: string[];
  vibes: string[];
  campusRhythm: string[];
  /** The onboarding answer to "What brings you here?". */
  intention: IntentId;
  /** Ideal first hangouts, from the onboarding hangout question. */
  firstHangout: string[];
  /** Passed the campus verification checks. */
  verified: boolean;
  /** Whether this person has already liked the viewer (a like becomes a match). */
  likesUser: boolean;
}
