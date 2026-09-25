import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyOnboardingData, userProfileFrom } from "@/lib/onboarding";
import { ownProfile, photo } from "@/test/fixtures";
import { jsonResponse, problemResponse, sentBody, stubApi } from "@/test/http";
import type { OnboardingData } from "@/types";
import { HttpProfileService } from "./HttpProfileService";

function answers(): OnboardingData {
  return {
    ...createEmptyOnboardingData(),
    name: "Aarushi",
    username: "aarushi",
    dobDay: "7",
    dobMonth: "5",
    dobYear: "2005",
    gender: "woman",
    college: "Whatever the device says",
    program: "Computer Science",
    year: "2nd year",
    semester: "Semester 3",
    graduationYear: "2028",
    city: "Gwalior",
    intention: "slow_burn",
    customIntention: "left over from before",
    interests: ["Music", "Coffee", "Books"],
    vibes: ["Calm"],
    campusRhythm: ["Library regular"],
    redFlags: ["flaky"],
    firstHangout: ["Campus walk"],
    prompt1: { q: "My ideal Sunday is…", a: "Chai." },
    prompt2: { q: "I'm surprisingly good at…", a: "Chess." },
    photos: [photo("0192f5c0-0000-7000-8000-0000000000b1"), photo("0192f5c0-0000-7000-8000-0000000000b2")],
    bio: "Tea, trees and puns.",
  };
}

describe("HttpProfileService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("saves progress without the college or photos", async () => {
    const fetchMock = stubApi({ "PUT /v1/profile/onboarding": () => new Response(null, { status: 204 }) });
    await new HttpProfileService().saveOnboarding({ phase: "question", stepIndex: 4, data: answers() });

    const body = sentBody(fetchMock.mock.calls[0]?.[1]) as { stepIndex: number; data: Record<string, unknown> };
    expect(body.stepIndex).toBe(4);
    expect(body.data).not.toHaveProperty("college");
    expect(body.data).not.toHaveProperty("photos");
    expect(body.data.redFlags).toEqual(["flaky"]);
  });

  it("resumes from the server's copy, dropping anything unknown", async () => {
    stubApi({
      "GET /v1/profile/onboarding": () =>
        jsonResponse(200, {
          phase: "question",
          stepIndex: 9,
          completed: false,
          updatedAt: "2026-09-25T10:00:00Z",
          data: { name: "Aarushi", gender: "robot", intention: "whatever", redFlags: ["flaky", "nope"] },
        }),
    });
    const progress = await new HttpProfileService().getOnboarding();
    expect(progress).toMatchObject({ phase: "question", stepIndex: 9, completed: false });
    expect(progress.data.name).toBe("Aarushi");
    expect(progress.data.gender).toBe("");
    expect(progress.data.intention).toBe("");
    expect(progress.data.redFlags).toEqual(["flaky"]);
    expect(progress.data.prompt1).toEqual({ q: "", a: "" });
  });

  it("completes with every answer in the server's shape", async () => {
    const fetchMock = stubApi({
      "POST /v1/profile/onboarding/complete": () => jsonResponse(201, ownProfile()),
    });
    await new HttpProfileService().completeOnboarding(answers());

    const body = sentBody(fetchMock.mock.calls[0]?.[1]) as Record<string, unknown>;
    expect(body).toMatchObject({
      birthDate: "2005-05-07",
      identity: "woman",
      customIntention: "", // only sent with a custom intention
      prompts: [
        { question: "My ideal Sunday is…", answer: "Chai." },
        { question: "I'm surprisingly good at…", answer: "Chess." },
      ],
    });
    expect(body).not.toHaveProperty("college");
    expect(body).not.toHaveProperty("photos");
  });

  it("reads 'no profile yet' as null", async () => {
    stubApi({ "GET /v1/profile/me": () => problemResponse(404, "profile_not_found") });
    await expect(new HttpProfileService().getOwnProfile()).resolves.toBeNull();
  });

  it("edits with the version it read", async () => {
    const fetchMock = stubApi({ "PATCH /v1/profile/me": () => jsonResponse(200, ownProfile({ version: 4 })) });
    const updated = await new HttpProfileService().updateOwnProfile(3, {
      bio: "New bio here.",
      prompts: [{ q: "My ideal Sunday is…", a: "Sleep." }],
    });
    expect(updated.version).toBe(4);
    expect(sentBody(fetchMock.mock.calls[0]?.[1])).toEqual({
      version: 3,
      bio: "New bio here.",
      prompts: [{ question: "My ideal Sunday is…", answer: "Sleep." }],
    });
  });
});

describe("userProfileFrom", () => {
  it("builds the app's profile from the server's, photos included", () => {
    const own = ownProfile({ identity: "self-describe", selfDescription: "Genderfluid" });
    const profile = userProfileFrom(own);
    expect(profile).toMatchObject({
      name: "Aarushi Sharma",
      gender: "Genderfluid",
      college: "MITS Gwalior",
      photos: own.photos.map((p) => p.url),
      prompts: [{ q: "My ideal Sunday is…", a: "Chai." }],
      version: 1,
    });
    expect(profile).not.toHaveProperty("redFlags");
    expect(profile).not.toHaveProperty("customRedFlag");
  });
});
