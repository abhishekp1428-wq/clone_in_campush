import type { IntentValue } from "./onboarding";
import type { Prompt } from "./profile";

/**
 * The signed-in student's own profile, built from the server's copy (red flags
 * are not part of it: they're private preferences, fetched only where needed).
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
  firstHangout: string[];
  prompts: Prompt[];
  /** The first photo is the main photo. */
  photos: string[];
  /** The same photos in the same order, as the small copy (see `DiscoveryProfile.thumbnails`). */
  thumbnails: string[];
  bio: string;
  preferences: string[];
  /** 0–100. */
  completeness: number;
  profileComplete: boolean;
  email?: string;
  /** The server's version of the profile (Edit profile sends it back). */
  version: number;
}
