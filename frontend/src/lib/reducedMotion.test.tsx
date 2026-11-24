import { render, renderHook } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as ReducedMotion from "./reducedMotion";

/*
 * Each test loads framer and this module afresh: framer keeps the device's
 * answer in one module-wide value, which is exactly what this drives.
 */
let framer: typeof FramerMotion;
let follow: typeof ReducedMotion;

/** Android's answer, as the app shell gives it. */
let animationsOff = false;
/** The browser's media query. */
let mediaReduces = false;

beforeEach(async () => {
  vi.resetModules();
  framer = await import("framer-motion");
  follow = await import("./reducedMotion");
  animationsOff = false;
  mediaReduces = false;
  vi.stubGlobal("CampusCrushMotion", { reduceMotion: () => animationsOff });
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: mediaReduces, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
});
afterEach(() => {
  delete document.documentElement.dataset.reducedMotion;
});

describe("reduced motion", () => {
  it("follows Android's \"Remove animations\", which never reaches the media query, everywhere motion asks", () => {
    animationsOff = true;
    follow.followReducedMotion();
    // Every useReducedMotion() caller (the Lift, covers, games)…
    expect(renderHook(() => framer.useReducedMotion()).result.current).toBe(true);
    // …framer's own MotionConfig reducedMotion="user"…
    expect(framer.prefersReducedMotion.current).toBe(true);
    // …and the CSS that mirrors the media query.
    expect(document.documentElement.dataset.reducedMotion).toBe("reduce");
  });

  it("is full motion when neither the browser nor the app shell asks for less", () => {
    follow.followReducedMotion();
    expect(renderHook(() => framer.useReducedMotion()).result.current).toBe(false);
    expect(document.documentElement.dataset.reducedMotion).toBe("no-preference");
  });

  it("follows the browser's media query where there's no app shell", () => {
    mediaReduces = true;
    vi.stubGlobal("CampusCrushMotion", undefined);
    follow.followReducedMotion();
    expect(renderHook(() => framer.useReducedMotion()).result.current).toBe(true);
  });

  it("takes the app shell's answer over the WebView's media query, which keeps what it read at start", () => {
    // Animations were off when the app started, and are back on now.
    mediaReduces = true;
    animationsOff = false;
    follow.followReducedMotion();
    expect(renderHook(() => framer.useReducedMotion()).result.current).toBe(false);
    expect(document.documentElement.dataset.reducedMotion).toBe("no-preference");
  });

  it("reads the setting again when the app comes back to the front", () => {
    follow.followReducedMotion();
    expect(framer.prefersReducedMotion.current).toBe(false);
    animationsOff = true; // changed in Settings while the app was away
    window.dispatchEvent(new Event(follow.MOTION_SETTING_EVENT));
    expect(document.documentElement.dataset.reducedMotion).toBe("reduce");
    // The next screen to appear moves the reduced way.
    expect(renderHook(() => framer.useReducedMotion()).result.current).toBe(true);
    const seen: (boolean | null)[] = [];
    function Probe() {
      seen.push(framer.useReducedMotion());
      return null;
    }
    render(
      <framer.MotionConfig reducedMotion="user">
        <Probe />
      </framer.MotionConfig>,
    );
    expect(seen.at(-1)).toBe(true);
  });
});
