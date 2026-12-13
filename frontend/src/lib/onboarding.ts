// Pure onboarding rules: answer validation and turning answers into a profile.
import { CAMPUS_CITY } from "@/config/campus";
import {
  IDENTITIES,
  LIMITS,
  MULTI_SELECT_STEPS,
  PHOTO_LIMITS,
  RED_FLAG_LIMITS,
  RED_FLAG_ORDER,
} from "@/config/onboarding";
import type {
  OnboardingData,
  OnboardingStepKey,
  ProfilePreviewModel,
  Prompt,
  RedFlagId,
  UserProfile,
} from "@/types";
import type { OwnProfile } from "@/services/profiles/ProfileService";
import { cleanCustomAnswer } from "./customAnswers";
import { intentDisplay } from "./intent";
import { isUsernameWellFormed } from "./username";

export const MIN_AGE = 18;
const MAX_AGE = 100;

export function createEmptyOnboardingData(): OnboardingData {
  return {
    name: "",
    username: "",
    dobDay: "",
    dobMonth: "",
    dobYear: "",
    gender: "",
    selfDescription: "",
    // The student's own college comes from their session (Onboarding sets it):
    // a fixed name here would be wrong the day a second campus opens.
    college: "",
    program: "",
    year: "",
    semester: "",
    graduationYear: "",
    // Almost everyone lives in the campus city, so "Where are you based?"
    // usually needs one tap.
    city: CAMPUS_CITY,
    campusLocation: "",
    intention: "",
    customIntention: "",
    interests: [],
    vibes: [],
    campusRhythm: [],
    redFlags: [],
    customRedFlag: "",
    firstHangout: [],
    prompt1: { q: "", a: "" },
    photos: [],
    bio: "",
  };
}

/** Keeps letters, digits, spaces and . ' - (any script). */
export function sanitizeDisplayName(value: string): string {
  return value.replace(/[^\p{L}\p{N} .'-]/gu, "");
}

/** A city as typed: letters, spaces and . ' - only. */
export function sanitizeCity(value: string): string {
  return value.replace(/[^\p{L} .'-]/gu, "").slice(0, LIMITS.city);
}

/**
 * Why a written answer (their own intent, their own red flag) can't be saved
 * yet, or null. `max` is a soft limit: they can type past it and trim back.
 */
export function writtenAnswerProblem(value: string, max: number): string | null {
  const answer = cleanCustomAnswer(value);
  if (answer === "") return "Tell us a little more.";
  if (answer.length > max) return `Keep it under ${max} characters.`;
  return null;
}

/** What the server said about each answer (`fields` of `profile_invalid`), by field. */
export type FieldProblems = Readonly<Record<string, string>>;

/** The problems still standing once the answers to `changed` have been edited. */
export function problemsLeft(problems: FieldProblems, changed: readonly string[]): FieldProblems {
  return Object.fromEntries(
    // A prompt's problem is on "prompts.0", and so on.
    Object.entries(problems).filter(([field]) => !changed.includes(field.split(".")[0] ?? field)),
  );
}

export function isRedFlagId(value: unknown): value is RedFlagId {
  return typeof value === "string" && (RED_FLAG_ORDER as readonly string[]).includes(value);
}

/** How many red flags someone has chosen, their own written one included. */
export function redFlagCount(ids: readonly RedFlagId[], custom: string): number {
  return ids.length + (custom.trim() ? 1 : 0);
}

/** Whether the answer to `step` is complete enough to continue. */
export function isStepComplete(
  step: OnboardingStepKey,
  data: OnboardingData,
  age: number | null,
): boolean {
  switch (step) {
    case "name":
      return data.name.trim().length >= 2 && isUsernameWellFormed(data.username);
    case "dob":
      return age !== null && age >= MIN_AGE && age <= MAX_AGE;
    case "gender":
      return (
        data.gender !== "" &&
        (data.gender !== "self-describe" ||
          data.selfDescription.trim().length >= 2)
      );
    case "study":
      return (
        data.college !== "" &&
        data.program !== "" &&
        data.year !== "" &&
        data.semester !== "" &&
        data.graduationYear !== ""
      );
    case "based":
      // Campus location is optional.
      return data.city.trim().length >= 2;
    case "intention":
      return (
        data.intention !== "" &&
        (data.intention !== "custom" ||
          writtenAnswerProblem(data.customIntention, LIMITS.customIntent) === null)
      );
    case "redFlags": {
      const count = redFlagCount(data.redFlags, data.customRedFlag);
      return (
        count >= RED_FLAG_LIMITS.min &&
        count <= RED_FLAG_LIMITS.max &&
        (data.customRedFlag.trim() === "" ||
          writtenAnswerProblem(data.customRedFlag, LIMITS.customRedFlag) === null)
      );
    }
    case "interests":
    case "vibes":
    case "rhythm":
    case "hangout": {
      const { field, min } = MULTI_SELECT_STEPS[step];
      return data[field].length >= min;
    }
    case "prompt1":
      return data.prompt1.q !== "" && data.prompt1.a.trim().length >= 3;
    case "photos":
      return data.photos.length >= PHOTO_LIMITS.min;
    case "bio":
      return data.bio.trim().length >= 8;
    case "preview":
      return true;
  }
}

/** The label a profile shows for an identity. */
export function identityLabel(identity: string, selfDescription: string): string {
  if (identity === "self-describe") return selfDescription.trim() || "Self-described";
  return IDENTITIES.find((option) => option.value === identity)?.label ?? identity;
}

/** The app's profile object from the server's copy. */
export function userProfileFrom(own: OwnProfile): UserProfile {
  return {
    name: own.name,
    username: own.username,
    age: own.age,
    birthday: own.birthDate,
    gender: identityLabel(own.identity, own.selfDescription),
    selfDescription: own.selfDescription,
    program: own.program,
    year: own.year,
    semester: own.semester,
    graduationYear: own.graduationYear,
    college: own.college.name,
    city: own.city,
    campusLocation: own.campusLocation,
    intention: own.intention,
    customIntention: own.customIntention,
    interests: own.interests,
    vibes: own.vibes,
    campusRhythm: own.campusRhythm,
    firstHangout: own.firstHangout,
    prompts: own.prompts.map((prompt) => ({ q: prompt.question, a: prompt.answer })),
    photos: own.photos.map((photo) => photo.url),
    thumbnails: own.photos.map((photo) => photo.thumbnailUrl),
    bio: own.bio,
    preferences: ["everyone"],
    completeness: own.completeness,
    profileComplete: true,
    version: own.version,
  };
}

/** Answered prompts only (both question and answer present). */
function answeredPrompts(data: OnboardingData): Prompt[] {
  return [data.prompt1].filter((p) => p.q && p.a.trim());
}

/**
 * What the preview step shows while answers are still editable — exactly what
 * other students would see, so nothing private (red flags) is in it.
 */
export function buildProfilePreview(
  data: OnboardingData,
  age: number | null,
): ProfilePreviewModel {
  return {
    name: data.name.trim() || "You",
    username: data.username,
    age,
    program: data.program,
    year: data.year,
    semester: data.semester,
    graduationYear: data.graduationYear,
    college: data.college,
    city: data.city.trim(),
    campusLocation: data.campusLocation,
    lookingFor: intentDisplay(data.intention, data.customIntention),
    lookingForIsCustom: data.intention === "custom",
    bio: data.bio.trim(),
    interests: data.interests,
    vibes: data.vibes,
    campusRhythm: data.campusRhythm,
    firstHangout: data.firstHangout,
    prompts: answeredPrompts(data),
    photos: data.photos.map((photo) => photo.url),
  };
}
