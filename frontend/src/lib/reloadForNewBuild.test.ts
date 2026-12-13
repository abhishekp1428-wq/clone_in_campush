import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_KEYS, readStoredJson } from "@/services/storage";
import { reloadForNewBuild } from "./reloadForNewBuild";

const reload = vi.fn();

beforeEach(() => {
  window.localStorage.clear();
  vi.stubGlobal("location", { ...window.location, reload });
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
});
afterEach(() => {
  reload.mockReset();
  vi.useRealTimers();
});

describe("a screen whose code a deploy removed", () => {
  it("reloads the app, once, and remembers when", () => {
    reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(typeof readStoredJson(STORAGE_KEYS.reloadedForNewBuildAt)).toBe("number");
  });

  it("is not reloaded again straight away, however many files fail or however often", () => {
    reloadForNewBuild();
    reloadForNewBuild();
    reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("is reloaded for a later deploy, once the minute is up", () => {
    vi.useFakeTimers();
    reloadForNewBuild();
    vi.advanceTimersByTime(59_000);
    reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2_000);
    reloadForNewBuild();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("is not reloaded when it can't be remembered, since that could loop", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });

  it("is not reloaded offline, where the screen offers Try again instead", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    reloadForNewBuild();
    expect(reload).not.toHaveBeenCalled();
  });
});
