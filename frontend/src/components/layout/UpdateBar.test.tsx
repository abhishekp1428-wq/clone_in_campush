import { fireEvent, render, screen, waitForElementToBeRemoved } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LATEST_APK_VERSION_CODE, LATEST_APK_VERSION_NAME } from "@/config/app";
import { STORAGE_KEYS, tryWriteStoredJson } from "@/services/storage";
import { UpdateBar } from "./UpdateBar";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile";

function runningApp(versionCode: number | null) {
  Object.defineProperty(window, "Capacitor", {
    value: { isNativePlatform: () => true },
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", {
    value: versionCode === null ? ANDROID : `${ANDROID} CampusCrush/${versionCode}`,
    configurable: true,
  });
}

function inBrowser() {
  Object.defineProperty(window, "Capacitor", { value: undefined, configurable: true });
  Object.defineProperty(navigator, "userAgent", { value: ANDROID, configurable: true });
}

function runningIosApp() {
  Object.defineProperty(window, "Capacitor", {
    value: { isNativePlatform: () => true },
    configurable: true,
  });
  Object.defineProperty(navigator, "userAgent", {
    value: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CampusCrush/7",
    configurable: true,
  });
}

const OUTDATED = LATEST_APK_VERSION_CODE - 1;

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  inBrowser();
  vi.useRealTimers();
});

describe("UpdateBar", () => {
  it("says nothing in a browser, which updates itself", () => {
    inBrowser();
    render(<UpdateBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("says nothing when the installed app is the published one", () => {
    runningApp(LATEST_APK_VERSION_CODE);
    render(<UpdateBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("never offers an Android APK update in the iOS app", () => {
    runningIosApp();
    render(<UpdateBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("offers the new app, by name, when the shell is behind", () => {
    runningApp(OUTDATED);
    render(<UpdateBar />);
    expect(screen.getByText(`Campus Crush ${LATEST_APK_VERSION_NAME} is ready`)).toBeInTheDocument();
    expect(screen.getByText(/stay signed in/)).toBeInTheDocument();
  });

  it("hands the download to the phone's browser, which the WebView can't do", () => {
    runningApp(OUTDATED);
    const assign = vi.fn();
    Object.defineProperty(window, "location", {
      value: { host: "campuscrush.cc", set href(url: string) { assign(url); } },
      configurable: true,
    });

    render(<UpdateBar />);
    fireEvent.click(screen.getByRole("button", { name: "Update" }));

    expect(assign).toHaveBeenCalledWith(
      "intent://campuscrush.cc/downloads/campus-crush.apk#Intent;scheme=https;action=android.intent.action.VIEW;end",
    );
  });

  it("stays away for a day after 'not now', then asks once more", async () => {
    runningApp(OUTDATED);
    const first = render(<UpdateBar />);
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    await waitForElementToBeRemoved(() => screen.queryByRole("status"));
    first.unmount();

    // Opening the app again the same evening: still quiet.
    const second = render(<UpdateBar />);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    second.unmount();

    // Once the day is up it may ask again.
    tryWriteStoredJson(STORAGE_KEYS.updateOfferedAgainAt, Date.now() - 1_000);
    render(<UpdateBar />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});
