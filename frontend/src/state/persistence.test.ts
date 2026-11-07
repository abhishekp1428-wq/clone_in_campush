import { beforeEach, describe, expect, it } from "vitest";
import {
  readStoredJson,
  removeAllStudentData,
  removeRetiredStorage,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";
import { initialAppState, loadAppState, saveAppState } from "./persistence";

const ALICE = "0192f7a0-0000-7000-8000-00000000a11c";
const BOB = "0192f7a0-0000-7000-8000-000000000b0b";

describe("per-student storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps each student's state apart", () => {
    saveAppState(ALICE, {
      ...initialAppState(),
      settings: { ...initialAppState().settings, appearance: "dark" },
    });

    expect(loadAppState(ALICE).settings.appearance).toBe("dark");
    expect(loadAppState(BOB).settings.appearance).toBe("light");
  });

  it("keeps no likes, quota or plan on the device (the server has them)", () => {
    writeStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE), {
      plan: "crush_plus_monthly",
      social: { likedIds: ["someone"], likeQuota: { remaining: 99, periodStart: 0 } },
    });
    const state = loadAppState(ALICE);
    const saved = JSON.stringify(state);
    expect(saved).not.toContain("likeQuota");
    expect(saved).not.toContain("someone");
    expect(saved).not.toContain("crush_plus_monthly");
    // Having chosen a plan meant the plan step was done.
    expect(state.social.flags.planStepDone).toBe(true);
    expect(initialAppState().social.flags.planStepDone).toBe(false);
  });

  it("drops the profile and photos earlier builds kept on the device", () => {
    writeStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE), {
      onboardingComplete: true,
      currentUser: { name: "Alice", photos: ["local-photo:old"], redFlags: ["flaky"] },
      profilePhotos: ["local-photo:a"],
    });
    const state = JSON.stringify(loadAppState(ALICE));
    expect(state).not.toContain("local-photo");
    expect(state).not.toContain("flaky");
  });

  it("removes data earlier builds kept on the device", () => {
    window.localStorage.setItem("campus_crush_accounts_v1", "[]");
    writeStoredJson(STORAGE_KEYS.appState, { onboardingComplete: true });
    writeStoredJson(STORAGE_KEYS.onboardingDraft, { phase: "question" });
    window.localStorage.setItem(`${STORAGE_KEYS.onboardingDraft}:${ALICE}`, "{}");
    window.localStorage.setItem("campus_crush_photos_v1", '{"a":"data:image/jpeg;base64,AAAA"}');
    saveAppState(ALICE, initialAppState());

    removeRetiredStorage();

    expect(window.localStorage.getItem("campus_crush_photos_v1")).toBeNull();

    expect(window.localStorage.getItem("campus_crush_accounts_v1")).toBeNull();
    expect(readStoredJson(STORAGE_KEYS.appState)).toBeUndefined();
    expect(readStoredJson(STORAGE_KEYS.onboardingDraft)).toBeUndefined();
    expect(window.localStorage.getItem(`${STORAGE_KEYS.onboardingDraft}:${ALICE}`)).toBeNull();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeDefined();
  });

  it("erases every student's data on the developer reset", () => {
    saveAppState(ALICE, initialAppState());
    saveAppState(BOB, initialAppState());
    writeStoredJson(STORAGE_KEYS.confessions, []);
    writeStoredJson(userScopedKey(STORAGE_KEYS.seenStories, ALICE), { post: 1 });

    removeAllStudentData();

    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeUndefined();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, BOB))).toBeUndefined();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.seenStories, ALICE))).toBeUndefined();
    expect(readStoredJson(STORAGE_KEYS.confessions)).toEqual([]);
  });
});
