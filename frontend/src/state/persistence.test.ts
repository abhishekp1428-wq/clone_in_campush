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
    saveAppState(ALICE, { ...initialAppState(0), plan: "free", profilePhotos: ["local-photo:a"] });

    expect(loadAppState(ALICE, 0).plan).toBe("free");
    expect(loadAppState(ALICE, 0).profilePhotos).toEqual(["local-photo:a"]);
    expect(loadAppState(BOB, 0).plan).toBeNull();
    expect(loadAppState(BOB, 0).profilePhotos).toEqual([]);
  });

  it("keeps the photos of a profile saved before Phase 7", () => {
    writeStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE), {
      onboardingComplete: true,
      currentUser: { name: "Alice", photos: ["local-photo:old"], redFlags: ["flaky"] },
    });
    const state = loadAppState(ALICE, 0);
    expect(state.profilePhotos).toEqual(["local-photo:old"]);
    expect(JSON.stringify(state)).not.toContain("flaky");
  });

  it("removes data earlier builds kept on the device", () => {
    window.localStorage.setItem("campus_crush_accounts_v1", "[]");
    writeStoredJson(STORAGE_KEYS.appState, { onboardingComplete: true });
    writeStoredJson(STORAGE_KEYS.onboardingDraft, { phase: "question" });
    window.localStorage.setItem(`${STORAGE_KEYS.onboardingDraft}:${ALICE}`, "{}");
    saveAppState(ALICE, initialAppState(0));

    removeRetiredStorage();

    expect(window.localStorage.getItem("campus_crush_accounts_v1")).toBeNull();
    expect(readStoredJson(STORAGE_KEYS.appState)).toBeUndefined();
    expect(readStoredJson(STORAGE_KEYS.onboardingDraft)).toBeUndefined();
    expect(window.localStorage.getItem(`${STORAGE_KEYS.onboardingDraft}:${ALICE}`)).toBeNull();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeDefined();
  });

  it("erases every student's data on the developer reset", () => {
    saveAppState(ALICE, initialAppState(0));
    saveAppState(BOB, initialAppState(0));
    writeStoredJson(STORAGE_KEYS.confessions, []);

    removeAllStudentData();

    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeUndefined();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, BOB))).toBeUndefined();
    expect(readStoredJson(STORAGE_KEYS.confessions)).toEqual([]);
  });
});
