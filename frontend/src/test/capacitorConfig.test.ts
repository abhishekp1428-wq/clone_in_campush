import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * The Android build reads capacitor.config.ts through the Capacitor CLI, on the
 * Node that runs it (CI's is 24). The CLI compiles the file to CommonJS and
 * Node can then refuse it, so this loads it the way `npx cap sync` does.
 */
describe("capacitor.config.ts", () => {
  // Vitest runs from frontend/, as the CLI does.
  const frontend = process.cwd();
  let extConfig: Record<string, unknown>;
  let appId: string;

  beforeAll(() => {
    const cli = resolve(frontend, "node_modules", "@capacitor", "cli", "bin", "capacitor");
    const out = execFileSync(process.execPath, [cli, "config", "--json"], {
      cwd: frontend,
      env: { ...process.env, CAP_SERVER_URL: "http://localhost:5174" },
      encoding: "utf8",
    });
    ({ appId, extConfig } = (JSON.parse(out) as { app: { appId: string; extConfig: Record<string, unknown> } }).app);
  }, 30_000);

  it("loads through the Capacitor CLI on this Node, with the app's version on the user agent", () => {
    const gradle = readFileSync(resolve(frontend, "android", "app", "build.gradle"), "utf8");
    const code = /versionCode\s+(\d+)/.exec(gradle)?.[1];
    expect(appId).toBe("com.campuscrush.app");
    expect(extConfig.appendUserAgent).toBe(`CampusCrush/${code}`);
    expect(extConfig.server).toMatchObject({ url: "http://localhost:5174", cleartext: true });
  });

  it("draws the clock and status icons light, over the app's dark board, whatever the phone's theme", () => {
    expect(extConfig.plugins).toMatchObject({ SystemBars: { style: "DARK" } });
  });

  // Some phones' WebViews report a smaller status bar inset than the bar really
  // is, so a page padded by env(safe-area-inset-top) slid under the clock. The
  // app pads itself natively instead (MainActivity), from Android's own
  // measurements, and Capacitor's own inset handling stays out of the way.
  it("leaves the system bars to MainActivity, which keeps the app clear of them on every phone", () => {
    expect(extConfig.plugins).toMatchObject({ SystemBars: { insetsHandling: "disable" } });
    const activity = readFileSync(
      resolve(frontend, "android", "app", "src", "main", "java", "com", "campuscrush", "app", "MainActivity.java"),
      "utf8",
    );
    expect(activity).toContain("padClearOfSystemBars");
  });

  it("paints the strips behind the clock and the gesture bar in the board's aubergine, not the theme's white", () => {
    const res = resolve(frontend, "android", "app", "src", "main", "res", "values");
    const styles = readFileSync(resolve(res, "styles.xml"), "utf8");
    const colors = readFileSync(resolve(res, "colors.xml"), "utf8");
    expect(styles).toMatch(/<item name="android:windowBackground">@color\/board<\/item>/);
    expect(colors).toMatch(/<color name="board">#21081D<\/color>/i);
  });
});

describe("capacitor.config.ts for a release", () => {
  it("opens the https site, with plain http refused", () => {
    const frontend = process.cwd();
    const cli = resolve(frontend, "node_modules", "@capacitor", "cli", "bin", "capacitor");
    const out = execFileSync(process.execPath, [cli, "config", "--json"], {
      cwd: frontend,
      env: { ...process.env, CAP_SERVER_URL: "https://campuscrush.cc" },
      encoding: "utf8",
    });
    const { extConfig } = (JSON.parse(out) as { app: { extConfig: Record<string, unknown> } }).app;
    expect(extConfig.server).toMatchObject({ url: "https://campuscrush.cc", cleartext: false });
    // Nothing but the app's own site opens inside it: the payment page must open in the browser.
    expect(extConfig.server).not.toHaveProperty("allowNavigation");
    expect(extConfig.plugins).toMatchObject({ SystemBars: { style: "DARK", insetsHandling: "disable" } });
  }, 30_000);
});
