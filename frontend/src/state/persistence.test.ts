import { beforeEach, describe, expect, it } from "vitest";
import { createEmptyOnboardingData } from "@/lib/onboarding";
import {
  readStoredJson,
  removeAllStudentData,
  removeRetiredStorage,
  STORAGE_KEYS,
  userScopedKey,
  writeStoredJson,
} from "@/services/storage";
import { clearOnboardingDraft, loadOnboardingDraft, saveOnboardingDraft } from "./onboardingDraft";
import { initialAppState, loadAppState, saveAppState } from "./persistence";

const ALICE = "0192f7a0-0000-7000-8000-00000000a11c";
const BOB = "0192f7a0-0000-7000-8000-000000000b0b";

describe("per-student storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps each student's state apart", () => {
    const aliceState = { ...initialAppState(0), onboardingComplete: true, plan: "free" as const };
    saveAppState(ALICE, aliceState);

    expect(loadAppState(ALICE, 0).onboardingComplete).toBe(true);
    expect(loadAppState(ALICE, 0).plan).toBe("free");
    expect(loadAppState(BOB, 0).onboardingComplete).toBe(false);
    expect(loadAppState(BOB, 0).plan).toBeNull();
  });

  it("keeps each student's onboarding draft apart", () => {
    saveOnboardingDraft(ALICE, {
      phase: "question",
      stepIndex: 3,
      data: { ...createEmptyOnboardingData(), name: "Alice" },
    });

    expect(loadOnboardingDraft(ALICE)?.data.name).toBe("Alice");
    expect(loadOnboardingDraft(BOB)).toBeNull();
    clearOnboardingDraft(ALICE);
    expect(loadOnboardingDraft(ALICE)).toBeNull();
  });

  it("removes data left by builds before server sign-in", () => {
    window.localStorage.setItem("campus_crush_accounts_v1", "[]");
    writeStoredJson(STORAGE_KEYS.appState, { onboardingComplete: true });
    writeStoredJson(STORAGE_KEYS.onboardingDraft, { phase: "question" });
    saveAppState(ALICE, initialAppState(0));

    removeRetiredStorage();

    expect(window.localStorage.getItem("campus_crush_accounts_v1")).toBeNull();
    expect(readStoredJson(STORAGE_KEYS.appState)).toBeUndefined();
    expect(readStoredJson(STORAGE_KEYS.onboardingDraft)).toBeUndefined();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeDefined();
  });

  it("erases every student's data on the developer reset", () => {
    saveAppState(ALICE, initialAppState(0));
    saveAppState(BOB, initialAppState(0));
    saveOnboardingDraft(BOB, { phase: "intro", stepIndex: 0, data: createEmptyOnboardingData() });
    writeStoredJson(STORAGE_KEYS.confessions, []);

    removeAllStudentData();

    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, ALICE))).toBeUndefined();
    expect(readStoredJson(userScopedKey(STORAGE_KEYS.appState, BOB))).toBeUndefined();
    expect(loadOnboardingDraft(BOB)).toBeNull();
    expect(readStoredJson(STORAGE_KEYS.confessions)).toEqual([]);
  });
});
