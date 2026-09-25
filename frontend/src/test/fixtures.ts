// Test-only server payloads.
import type { OwnProfile } from "@/services";
import type { ProfilePhoto } from "@/types";

export const MITS = {
  id: "0192f5c0-0000-7000-8000-00000000c011",
  slug: "mits-gwalior",
  name: "MITS Gwalior",
  city: "Gwalior",
};

/** A processed photo as the server returns it (the URL is a test placeholder). */
export function photo(id: string): ProfilePhoto {
  return {
    id,
    url: `https://media.test/media/${id}/large.jpg?X-Amz-Signature=test`,
    thumbnailUrl: `https://media.test/media/${id}/small.jpg?X-Amz-Signature=test`,
    width: 960,
    height: 1280,
  };
}

export function ownProfile(overrides: Partial<OwnProfile> = {}): OwnProfile {
  return {
    username: "aarushi",
    name: "Aarushi Sharma",
    birthDate: "2005-05-17",
    age: 21,
    identity: "woman",
    selfDescription: "",
    college: MITS,
    program: "Computer Science",
    year: "2nd year",
    semester: "Semester 3",
    graduationYear: "2028",
    city: "Gwalior",
    campusLocation: "Hostel",
    intention: "slow_burn",
    customIntention: "",
    interests: ["Music", "Coffee", "Books"],
    vibes: ["Calm"],
    campusRhythm: ["Library regular"],
    firstHangout: ["Campus walk"],
    prompts: [{ question: "My ideal Sunday is…", answer: "Chai.", isCustom: false }],
    bio: "Tea, trees and terrible puns.",
    photos: [photo("0192f5c0-0000-7000-8000-0000000000a1"), photo("0192f5c0-0000-7000-8000-0000000000a2")],
    completeness: 86,
    onboardingCompletedAt: "2026-09-25T10:00:00Z",
    version: 1,
    ...overrides,
  };
}
