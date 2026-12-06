import { afterEach, describe, expect, it } from "vitest";
import { FIRST_APK_OPENED_BY_LINK, LATEST_APK_VERSION_CODE } from "@/config/app";
import { appUpdateWaiting, downloadLatestApp, installedAppVersion, opensFromBrowser } from "./appVersion";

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

  it("does not prompt an Android browser that happens to have a missing user agent", () => {
    Object.defineProperty(navigator, "userAgent", { value: "", configurable: true });
    expect(installedAppVersion()).toBeNull();
    expect(appUpdateWaiting()).toBe(false);
  });

  it("treats a malformed Android version marker as the last unmarked release", () => {
    inApp(`${ANDROID} CampusCrush/9999999999999999999999999999999999`);
    expect(installedAppVersion()).toBe(5);
    expect(appUpdateWaiting()).toBe(true);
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

  it("does not offer the Android APK update to the iOS shell", () => {
    inApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CampusCrush/7");
    expect(installedAppVersion()).toBeNull();
    expect(appUpdateWaiting()).toBe(false);
  });

  it("does not navigate to an APK from iOS", () => {
    inApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CampusCrush/7");
    const href = window.location.href;
    downloadLatestApp();
    expect(window.location.href).toBe(href);
  });
});

describe("opening the app again from the phone's browser", () => {
  it("is something an Android app does from 1.8 on", () => {
    inApp(`${ANDROID} CampusCrush/${FIRST_APK_OPENED_BY_LINK - 1}`);
    expect(opensFromBrowser()).toBe(false);

    inApp(`${ANDROID} CampusCrush/${FIRST_APK_OPENED_BY_LINK}`);
    expect(opensFromBrowser()).toBe(true);
  });

  it("is nothing a browser or the iOS app does", () => {
    Object.defineProperty(navigator, "userAgent", {
      value: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36",
      configurable: true,
    });
    expect(opensFromBrowser()).toBe(false);
    inApp("Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 CampusCrush/9");
    expect(opensFromBrowser()).toBe(false);
  });
});
