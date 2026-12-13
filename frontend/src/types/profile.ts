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
  /**
   * A video arrives in this same shape: `url` and `thumbnailUrl` are its
   * poster frame, so anything that only knows how to draw a picture still
   * draws something true. This is the only way to tell the two apart, and it
   * is null on every photo.
   */
  videoUrl?: string | null;
  durationMs?: number | null;
}

/** A question/answer pair shown on a profile ("My ideal Sunday is…"). */
export interface Prompt {
  q: string;
  a: string;
}

/**
 * Another student, as shown in Discover, the Match Moment and Duo: their public
 * profile from the server (never their identity, birthday or red flags). Uses the
 * same vocabulary as the viewer's own onboarding answers (config/onboarding.ts).
 */
export interface DiscoveryProfile {
  /** Their profile's public id (not an account id). */
  id: ProfileId;
  name: string;
  /** Their handle, without the "@". */
  username: string;
  age: number;
  college: string;
  city: string;
  /** Where they stay around campus ("Hostel"…), or "". */
  campusLocation: string;
  bio: string;
  prompts: Prompt[];
  /** The first photo is the main photo. */
  photos: string[];
  /**
   * The same photos in the same order, as the small copy (320 px on the longest
   * side). Where a photo is drawn under about 160 px, draw this one: it is a
   * fraction of the bytes, which is most of what a list of people costs on mobile data.
   */
  thumbnails: string[];
  interests: string[];
  vibes: string[];
  campusRhythm: string[];
  /** The onboarding answer to "What brings you here?", or "custom" for their own words. */
  intention: IntentId | "custom";
  /** Their own words when `intention` is "custom", otherwise "". */
  customIntention: string;
  /** Ideal first hangouts, from the onboarding hangout question. */
  firstHangout: string[];
  /** Passed the campus verification checks. */
  verified: boolean;
}
