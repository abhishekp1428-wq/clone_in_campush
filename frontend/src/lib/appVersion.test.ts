import { afterEach, describe, expect, it } from "vitest";
import { LATEST_APK_VERSION_CODE } from "@/config/app";
import { appUpdateWaiting, installedAppVersion } from "./appVersion";

/** Pretends to be the Android shell, with or without the version marker. */
function inApp(userAgent: string) {
  Object.defineProperty(window, "Capacitor", {
    value: { isNativePlatform: () => true },
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", { value: userAgent, configurable: true });
}

const ANDROID = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile";

afterEach(() => {
  Object.defineProperty(window, "Capacitor", { value: undefined, configurable: true });
});

describe("which app is running", () => {
  it("is nothing to update in a browser", () => {
    expect(installedAppVersion()).toBeNull();
    expect(appUpdateWaiting()).toBe(false);
  });

  it("reads the version the shell puts on the user agent", () => {
    inApp(`${ANDROID} CampusCrush/9`);
    expect(installedAppVersion()).toBe(9);
  });

  it("takes an app with no marker for the last one that had none", () => {
    // Every version from the marker onwards says so, so silence dates it.
    inApp(ANDROID);
    expect(installedAppVersion()).toBe(5);
  });

  it("offers an update only to an app behind the published one", () => {
    inApp(`${ANDROID} CampusCrush/${LATEST_APK_VERSION_CODE - 1}`);
    expect(appUpdateWaiting()).toBe(true);

    inApp(`${ANDROID} CampusCrush/${LATEST_APK_VERSION_CODE}`);
    expect(appUpdateWaiting()).toBe(false);
  });

  it("never offers an update to an app ahead of the site", () => {
    // A tester on tomorrow's build shouldn't be sent backwards.
    inApp(`${ANDROID} CampusCrush/${LATEST_APK_VERSION_CODE + 3}`);
    expect(appUpdateWaiting()).toBe(false);
  });
});
