import { defineConfig } from "@playwright/test";
import { API_PORT, BACKEND_DIR, PYTHON, WEB_ORIGIN, WEB_PORT, apiEnv } from "./e2e/support/server";

// Browser tests against the real stack: the FastAPI app (its own database,
// Redis db and photo bucket, writing email to its outbox folder), the Vite dev
// server proxying /v1 to it, and the docker compose object store (RustFS) for photos.
// Needs `docker compose up -d` in backend/. See docs/03-engineering/build-phases/phase-04/TESTING.md.
//
// The ports, paths and the API's environment live in e2e/support/server.ts, so
// that a spec reaching the backend's CLI uses the same database this starts.

export default defineConfig({
  testDir: "./e2e",
  // One API and one database: run the specs one after another.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // One retry on CI only, where runners are shared and slower: a test that passes
  // the second time is reported as flaky (so it still gets looked at) instead of
  // failing the build. Locally a failure is always a failure.
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: WEB_ORIGIN,
    // The Microsoft Edge installed on the machine (CI installs it with `npx playwright install msedge`).
    channel: "msedge",
    trace: "retain-on-failure",
    // The human check uses the camera: Chromium's synthetic camera, permission granted.
    permissions: ["camera"],
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    },
  },
  webServer: [
    {
      command: `${PYTHON} scripts/serve_e2e.py --port ${API_PORT}`,
      cwd: BACKEND_DIR,
      url: `http://127.0.0.1:${API_PORT}/health/ready`,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
      env: { ...apiEnv },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: WEB_ORIGIN,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "ignore",
      env: { DEV_API_TARGET: `http://127.0.0.1:${API_PORT}` },
    },
  ],
});
