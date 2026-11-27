/**
 * Where the end-to-end stack runs, and the configuration it runs with.
 *
 * Shared by `playwright.config.ts`, which starts the API and the dev server,
 * and by `support/plans.ts`, which reaches the backend's own CLI. One copy, so
 * a spec can never act on a different database than the server was started
 * with — the CLI would happily grant a plan in the development database and
 * the test would then fail for no visible reason.
 */
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Both overridable: a second `npm run dev` lands on 5174 while one already holds
// 5173, and a second worktree runs its own lane beside this one (E2E_LANE below).
export const API_PORT = Number(process.env.E2E_API_PORT ?? 8010);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);
export const WEB_ORIGIN = `http://localhost:${WEB_PORT}`;

/** The backend checkout, resolved from this file so the working directory doesn't matter. */
export const BACKEND_DIR = fileURLToPath(new URL("../../../backend", import.meta.url));
/** Its virtualenv's interpreter, relative to BACKEND_DIR. */
export const PYTHON = process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";
/** Where the API writes the emails it "sends" (the outbox transport); emptied at each start. */
export const E2E_MAIL_DIR = join(BACKEND_DIR, ".e2e-mail");

/**
 * The API's environment: its own database, Redis logical database and photo
 * bucket, so browser tests never touch development data. `serve_e2e.py`
 * refuses to start if any of the three points elsewhere.
 *
 * A second lane (`E2E_LANE`, with `E2E_LANE_REDIS_DB`, `E2E_DATABASE_URL`,
 * `E2E_REDIS_URL`, `E2E_MEDIA_BUCKET` and its own ports) runs beside the default
 * one without wiping it: `serve_e2e.py` holds the lane to its own three stores.
 */
const lane: Record<string, string> = process.env.E2E_LANE
  ? { E2E_LANE: process.env.E2E_LANE, E2E_LANE_REDIS_DB: process.env.E2E_LANE_REDIS_DB ?? "" }
  : {};

export const apiEnv = {
  ...lane,
  APP_ENV: "local",
  DATABASE_URL:
    process.env.E2E_DATABASE_URL ??
    "postgresql+asyncpg://campus_crush:campus_crush_local_only@localhost:5432/campus_crush_e2e",
  REDIS_URL: process.env.E2E_REDIS_URL ?? "redis://localhost:6379/14",
  CORS_ALLOWED_ORIGINS: WEB_ORIGIN,
  AUTH_SECRET: "e2e-local-only-auth-secret-0000000000000000",
  FIELD_ENCRYPTION_KEYS: "e2e:e2e-local-only-field-encryption-key-000000000000",
  EMAIL_TRANSPORT: "outbox",
  EMAIL_OUTBOX_DIR: E2E_MAIL_DIR,
  // Every spec signs in from the same IP; the per-IP caps are tested in pytest.
  AUTH_OTP_IP_LIMIT: "1000",
  AUTH_VERIFY_IP_LIMIT: "1000",
  GOOGLE_CLIENT_ID: "",
  // Photos: the browser uploads to and loads from the local store directly.
  MEDIA_BUCKET: process.env.E2E_MEDIA_BUCKET ?? "campus-crush-media-e2e",
  MEDIA_REGION: "us-east-1",
  MEDIA_S3_ENDPOINT_URL: process.env.E2E_S3_ENDPOINT ?? "http://127.0.0.1:9000",
  MEDIA_ACCESS_KEY_ID: "campus-crush-local",
  MEDIA_SECRET_ACCESS_KEY: "campus-crush-local-only",
  MEDIA_MODERATION_PROVIDER: "local_dev",
  MEDIA_WORKER: "embedded",
  LOG_LEVEL: "WARNING",
} as const;
