import { afterEach, describe, expect, it, vi } from "vitest";
import { isInstalledApp, isNativeApp, whichDevice } from "./platform";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const LAPTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36";

function pretend({
  ua,
  standalone = false,
  iosHomeScreen = false,
  native = false,
}: {
  ua: string;
  standalone?: boolean;
  iosHomeScreen?: boolean;
  native?: boolean;
}) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  Object.defineProperty(navigator, "standalone", { value: iosHomeScreen, configurable: true });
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
});
