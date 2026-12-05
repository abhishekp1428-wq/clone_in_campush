import { afterEach, describe, expect, it, vi } from "vitest";
import { isInstalledApp, isInstalledWebApp, isNativeApp, whichDevice } from "./platform";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0.0.0 Mobile/15E148 Safari/604.1";
const ANDROID_FIREFOX = "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36";

function pretend({
  ua,
  standalone = false,
  iosHomeScreen = false,
  native = false,
  platform,
  touchPoints = 0,
}: {
  ua: string;
  standalone?: boolean;
  iosHomeScreen?: boolean;
  native?: boolean;
  platform?: string;
  touchPoints?: number;
}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  Object.defineProperty(navigator, "standalone", { value: iosHomeScreen, configurable: true });
  Object.defineProperty(navigator, "platform", { value: platform ?? "", configurable: true });
  Object.defineProperty(navigator, "maxTouchPoints", { value: touchPoints, configurable: true });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: standalone && query.includes("standalone") }));
  (window as { Capacitor?: unknown }).Capacitor = native ? { isNativePlatform: () => true } : undefined;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (window as { Capacitor?: unknown }).Capacitor;
});

describe("the app only runs installed", () => {
  it("runs in the Android app", () => {
    pretend({ ua: ANDROID, native: true });
    expect(isNativeApp()).toBe(true);
    expect(isInstalledApp()).toBe(true);
  });

  it("recognizes the iOS shell when the remote page has no Capacitor bridge", () => {
    pretend({ ua: `${IPHONE} CampusCrush/8` });
    expect(isNativeApp()).toBe(true);
    expect(isInstalledApp()).toBe(true);
  });

  it("recognizes a remote Android shell from its marker without the bridge", () => {
    pretend({ ua: `${ANDROID} CampusCrush/8` });
    expect(isNativeApp()).toBe(true);
    expect(isInstalledApp()).toBe(true);
  });

  it("runs from a home screen on Android and iPhone", () => {
    pretend({ ua: ANDROID, standalone: true });
    expect(isInstalledApp()).toBe(true);
    pretend({ ua: IPHONE, iosHomeScreen: true });
    expect(isInstalledApp()).toBe(true);
  });

  it("does not run in a phone's browser", () => {
    pretend({ ua: ANDROID });
    expect(isInstalledApp()).toBe(false);
    pretend({ ua: IPHONE });
    expect(isInstalledApp()).toBe(false);
  });

  it("keeps iPhone Safari and desktop browsers outside the installed app", () => {
    pretend({ ua: IPHONE });
    expect(isNativeApp()).toBe(false);
    expect(isInstalledApp()).toBe(false);
    pretend({ ua: LAPTOP });
    expect(isNativeApp()).toBe(false);
    expect(isInstalledApp()).toBe(false);
  });

  it("treats a missing or unexpected user agent as a browser", () => {
    pretend({ ua: "" });
    expect(isNativeApp()).toBe(false);
    expect(isInstalledApp()).toBe(false);
    Object.defineProperty(navigator, "userAgent", { value: undefined, configurable: true });
    expect(isNativeApp()).toBe(false);
    expect(isInstalledApp()).toBe(false);
    pretend({ ua: "unrecognized user agent" });
    expect(isNativeApp()).toBe(false);
    expect(isInstalledApp()).toBe(false);
  });

  it("does not run on a computer, even installed there", () => {
    pretend({ ua: LAPTOP });
    expect(isInstalledApp()).toBe(false);
    pretend({ ua: LAPTOP, standalone: true });
    expect(isInstalledApp()).toBe(false);
  });

  it("knows which install steps to show", () => {
    pretend({ ua: ANDROID });
    expect(whichDevice()).toBe("android");
    pretend({ ua: IPHONE });
    expect(whichDevice()).toBe("iphone");
    pretend({ ua: LAPTOP });
    expect(whichDevice()).toBe("computer");
  });

  it("detects iPad Safari and iPadOS desktop mode", () => {
    pretend({ ua: IPAD });
    expect(whichDevice()).toBe("iphone");
    pretend({ ua: LAPTOP.replace("Windows NT 10.0; Win64; x64", "Macintosh; Intel Mac OS X 10_15_7"), platform: "MacIntel", touchPoints: 5 });
    expect(whichDevice()).toBe("iphone");
  });

  it("detects iOS Chrome, Android Chrome and Android Firefox as their mobile platforms", () => {
    pretend({ ua: IOS_CHROME });
    expect(whichDevice()).toBe("iphone");
    pretend({ ua: ANDROID });
    expect(whichDevice()).toBe("android");
    pretend({ ua: ANDROID_FIREFOX });
    expect(whichDevice()).toBe("android");
  });

  it("detects installed PWAs in standalone display mode or on the iOS home screen", () => {
    pretend({ ua: IPHONE, standalone: true });
    expect(isInstalledWebApp()).toBe(true);
    pretend({ ua: IPHONE, iosHomeScreen: true });
    expect(isInstalledWebApp()).toBe(true);
    pretend({ ua: IPHONE });
    expect(isInstalledWebApp()).toBe(false);
  });
});
