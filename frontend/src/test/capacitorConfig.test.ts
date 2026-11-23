import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Android build reads capacitor.config.ts through the Capacitor CLI, on the
 * Node that runs it (CI's is 24). The CLI compiles the file to CommonJS and
 * Node can then refuse it, so this loads it the way `npx cap sync` does.
 */
describe("capacitor.config.ts", () => {
  it("loads through the Capacitor CLI on this Node, with the app's version on the user agent", () => {
    // Vitest runs from frontend/, as the CLI does.
    const frontend = process.cwd();
    const cli = resolve(frontend, "node_modules", "@capacitor", "cli", "bin", "capacitor");
    const out = execFileSync(process.execPath, [cli, "config", "--json"], {
      cwd: frontend,
      env: { ...process.env, CAP_SERVER_URL: "http://localhost:5174" },
      encoding: "utf8",
    });
    const config = JSON.parse(out) as { app: { appId: string; extConfig: Record<string, unknown> } };
    const gradle = readFileSync(resolve(frontend, "android", "app", "build.gradle"), "utf8");
    const code = /versionCode\s+(\d+)/.exec(gradle)?.[1];
    expect(config.app.appId).toBe("com.campuscrush.app");
    expect(config.app.extConfig.appendUserAgent).toBe(`CampusCrush/${code}`);
    expect(config.app.extConfig.server).toMatchObject({ url: "http://localhost:5174", cleartext: true });
  }, 30_000);
});
