// Prepares the existing Capacitor iOS project to open the deployed app.
//
//   CAP_SERVER_URL=https://campuscrush.cc npm run ios:sync
//
// The iOS app opens the same first-party site as Android, so its HttpOnly
// session cookie and relative API requests use the production origin.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..");
const IOS_PROJECT = join(FRONTEND, "ios", "App", "App.xcodeproj");
const [command = "sync"] = process.argv.slice(2);

function fail(message) {
  console.error(`\n[x] ${message}\n`);
  process.exit(1);
}

if (command !== "sync") fail(`Unknown command "${command}": use sync.`);
if (!existsSync(IOS_PROJECT)) fail("The iOS project is missing. Add it with `npx cap add ios`.");

const serverUrl = process.env.CAP_SERVER_URL;
if (!serverUrl) fail("Set CAP_SERVER_URL to the site the app opens, e.g. https://campuscrush.cc");

let site;
try {
  site = new URL(serverUrl);
} catch {
  fail("CAP_SERVER_URL must be a valid URL.");
}

if (site.protocol !== "https:" && !(site.protocol === "http:" && ["localhost", "127.0.0.1"].includes(site.hostname))) {
  fail("Use https for the app, or http://localhost for local development.");
}

const template = readFileSync(join(FRONTEND, "scripts", "offline.html"), "utf8");
const shell = join(FRONTEND, "native-shell");
mkdirSync(shell, { recursive: true });
writeFileSync(join(shell, "index.html"), template.replaceAll("__SITE_URL__", JSON.stringify(`${site.origin}/`)));

try {
  const capacitorCli = join(FRONTEND, "node_modules", "@capacitor", "cli", "bin", "capacitor");
  execFileSync(process.execPath, [capacitorCli, "sync", "ios"], { cwd: FRONTEND, stdio: "inherit" });
} catch (error) {
  fail(`Capacitor iOS sync failed (exit ${error.status ?? "?"}).`);
}
