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
    expect(extConfig.server).toMatchObject({ url: "https://campuscrush.cc", cleartext: false, allowNavigation: ["*.razorpay.com"] });
    expect(extConfig.plugins).toMatchObject({ SystemBars: { style: "DARK", insetsHandling: "native" } });
  }, 30_000);
});
