import { afterEach, describe, expect, it, vi } from "vitest";
import { applyThemePreference, readThemePreference, saveThemePreference } from "./theme";

describe("theme preference", () => {
  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.theme;
    vi.restoreAllMocks();
  });

  it("defaults to plum", () => {
    expect(readThemePreference()).toBe("plum");
  });

  it("persists the choice and applies it to the document", () => {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.append(meta);
    saveThemePreference("dark");
    expect(readThemePreference()).toBe("dark");
    applyThemePreference("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute("content")).toBe("#101012");
  });

  it("follows device color changes for Match device", () => {
    let listener: ((event: MediaQueryListEvent) => void) | undefined;
    const media = {
      matches: true,
      addEventListener: vi.fn((_type: string, callback: (event: MediaQueryListEvent) => void) => { listener = callback; }),
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList;
    vi.stubGlobal("matchMedia", vi.fn(() => media));

    const cleanup = applyThemePreference("system");
    expect(document.documentElement.dataset.theme).toBe("dark");
    Object.defineProperty(media, "matches", { value: false, configurable: true });
    listener?.({ matches: false } as MediaQueryListEvent);
    expect(document.documentElement.dataset.theme).toBe("light");
    cleanup();
    expect(media.removeEventListener).toHaveBeenCalledOnce();
  });
});
