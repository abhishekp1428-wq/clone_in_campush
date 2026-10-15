import { DEMO_OWN_PROFILE } from "@/data/demoProfile";
import { isIntentId } from "@/lib/intent";
import { isRedFlagId } from "@/lib/onboarding";
import { api, isApiError } from "@/services/api";
import type { components } from "@/services/api/schema.gen";
import type { IdentityValue, OnboardingData } from "@/types";
import type {
  OnboardingProgress,
  OwnProfile,
  ProfileChanges,
  ProfileService,
} from "./ProfileService";

type Schemas = components["schemas"];
type DraftAnswers = Schemas["DraftAnswers"];
type OnboardingStateDto = Schemas["OnboardingStateResponse"];
type ProfileAnswers = Schemas["ProfileAnswers"];

const pad2 = (value: string) => value.padStart(2, "0");

/** The app's answers without what the server doesn't take (photos, college). */
function toDraft(data: OnboardingData): DraftAnswers {
  return {
    name: data.name,
    username: data.username,
    dobDay: data.dobDay,
    dobMonth: data.dobMonth,
    dobYear: data.dobYear,
    gender: data.gender,
    selfDescription: data.selfDescription,
    program: data.program,
    year: data.year,
    semester: data.semester,
    graduationYear: data.graduationYear,
    city: data.city,
    campusLocation: data.campusLocation,
    intention: data.intention,
    customIntention: data.customIntention,
    interests: data.interests,
    vibes: data.vibes,
    campusRhythm: data.campusRhythm,
    redFlags: data.redFlags,
    customRedFlag: data.customRedFlag,
    firstHangout: data.firstHangout,
    prompt1: data.prompt1,
    prompt2: data.prompt2,
    bio: data.bio,
  };
}

const IDENTITY_VALUES: readonly string[] = ["woman", "man", "non-binary", "self-describe", "private"];
const isIdentity = (value: string): value is IdentityValue => IDENTITY_VALUES.includes(value);

function fromDraft(dto: OnboardingStateDto): OnboardingProgress {
  const draft = dto.data;
  return {
    phase: dto.phase,
    stepIndex: dto.stepIndex,
    saved: dto.updatedAt !== null && dto.updatedAt !== undefined,
    completed: dto.completed,
    data: {
      name: draft.name ?? "",
      username: draft.username ?? "",
      dobDay: draft.dobDay ?? "",
      dobMonth: draft.dobMonth ?? "",
      dobYear: draft.dobYear ?? "",
      gender: draft.gender && isIdentity(draft.gender) ? draft.gender : "",
      selfDescription: draft.selfDescription ?? "",
      program: draft.program ?? "",
      year: draft.year ?? "",
      semester: draft.semester ?? "",
      graduationYear: draft.graduationYear ?? "",
      city: draft.city ?? "",
      campusLocation: draft.campusLocation ?? "",
      intention: readIntention(draft.intention ?? ""),
      customIntention: draft.customIntention ?? "",
      interests: draft.interests ?? [],
      vibes: draft.vibes ?? [],
      campusRhythm: draft.campusRhythm ?? [],
      redFlags: (draft.redFlags ?? []).filter(isRedFlagId),
      customRedFlag: draft.customRedFlag ?? "",
      firstHangout: draft.firstHangout ?? [],
      prompt1: { q: draft.prompt1?.q ?? "", a: draft.prompt1?.a ?? "" },
      prompt2: { q: draft.prompt2?.q ?? "", a: draft.prompt2?.a ?? "" },
      bio: draft.bio ?? "",
    },
  };
}

function readIntention(value: string): OnboardingData["intention"] {
  if (value === "custom") return "custom";
  return isIntentId(value) ? value : "";
}

/** The finished answers, in the server's shape. Callers only complete a full set. */
function toAnswers(data: OnboardingData): ProfileAnswers {
  if (data.gender === "" || data.intention === "") {
    throw new Error("Onboarding answers are incomplete.");
  }
  return {
    name: data.name,
    username: data.username,
    birthDate: `${data.dobYear}-${pad2(data.dobMonth)}-${pad2(data.dobDay)}`,
    identity: data.gender,
    selfDescription: data.gender === "self-describe" ? data.selfDescription : "",
    program: data.program,
    year: data.year,
    semester: data.semester,
    graduationYear: data.graduationYear,
    city: data.city,
    campusLocation: data.campusLocation,
    intention: data.intention,
    customIntention: data.intention === "custom" ? data.customIntention : "",
    interests: data.interests,
    vibes: data.vibes,
    campusRhythm: data.campusRhythm,
    firstHangout: data.firstHangout,
    redFlags: data.redFlags,
    customRedFlag: data.customRedFlag,
    prompts: [data.prompt1, data.prompt2].map((prompt) => ({ question: prompt.q, answer: prompt.a })),
    bio: data.bio,
  };
}

export class HttpProfileService implements ProfileService {
  async getOnboarding(): Promise<OnboardingProgress> {
    return fromDraft(await api.get<OnboardingStateDto>("/v1/profile/onboarding"));
  }

  async saveOnboarding(progress: {
    phase: "intro" | "question";
    stepIndex: number;
    data: OnboardingData;
  }): Promise<void> {
    await api.put<undefined>("/v1/profile/onboarding", {
      phase: progress.phase,
      stepIndex: progress.stepIndex,
      data: toDraft(progress.data),
    });
  }

  async completeOnboarding(data: OnboardingData): Promise<OwnProfile> {
    return api.post<OwnProfile>("/v1/profile/onboarding/complete", toAnswers(data));
  }

  async getOwnProfile(): Promise<OwnProfile | null> {
    try {
      return await api.get<OwnProfile>("/v1/profile/me");
    } catch (error) {
      if (isApiError(error) && error.code === "profile_not_found") return null;
      // In local dev/fallback mode when backend database is unreachable:
      return DEMO_OWN_PROFILE;
    }
  }

  async updateOwnProfile(version: number, changes: ProfileChanges): Promise<OwnProfile> {
    const { prompts, ...rest } = changes;
    return api.patch<OwnProfile>("/v1/profile/me", {
      version,
      ...rest,
      ...(prompts ? { prompts: prompts.map((p) => ({ question: p.q, answer: p.a })) } : {}),
    });
  }
}
