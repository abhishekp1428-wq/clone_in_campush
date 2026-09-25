import { defineConfig } from "@playwright/test";

// Browser tests against the real stack: the FastAPI app (its own database,
// Redis db and photo bucket), the Vite dev server proxying /v1 to it, Mailpit
// for email and the docker compose object store (RustFS) for photos.
// Needs `docker compose up -d` in backend/. See docs/production/phase-04/TESTING.md.

const API_PORT = 8010;
const WEB_PORT = 5174;
const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;
const python = process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  // One API and one database: run the specs one after another.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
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
      command: `${python} scripts/serve_e2e.py --port ${API_PORT}`,
      cwd: "../backend",
      url: `http://127.0.0.1:${API_PORT}/health/ready`,
      timeout: 120_000,
      reuseExistingServer: false,
      stdout: "ignore",
      stderr: "pipe",
      env: {
        APP_ENV: "local",
        DATABASE_URL:
          process.env.E2E_DATABASE_URL ??
          "postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_e2e",
        REDIS_URL: process.env.E2E_REDIS_URL ?? "redis://localhost:6379/14",
        CORS_ALLOWED_ORIGINS: WEB_ORIGIN,
        AUTH_SECRET: "e2e-local-only-auth-secret-0000000000000000",
        FIELD_ENCRYPTION_KEYS: "e2e:e2e-local-only-field-encryption-key-000000000000",
        EMAIL_TRANSPORT: "smtp",
        SMTP_HOST: "localhost",
        SMTP_PORT: "1025",
        // Every spec signs in from the same IP; the per-IP caps are tested in pytest.
        AUTH_OTP_IP_LIMIT: "1000",
        AUTH_VERIFY_IP_LIMIT: "1000",
        GOOGLE_CLIENT_ID: "",
        // Photos: the browser uploads to and loads from the local store directly.
        MEDIA_BUCKET: "campus-crush-media-e2e",
        MEDIA_REGION: "us-east-1",
        MEDIA_S3_ENDPOINT_URL: process.env.E2E_S3_ENDPOINT ?? "http://127.0.0.1:9000",
        MEDIA_ACCESS_KEY_ID: "campus-crush-local",
        MEDIA_SECRET_ACCESS_KEY: "campus-crush-local-only",
        MEDIA_MODERATION_PROVIDER: "local_dev",
        MEDIA_WORKER: "embedded",
        LOG_LEVEL: "WARNING",
      },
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
