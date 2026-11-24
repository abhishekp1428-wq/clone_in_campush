// Builds the Android app.
//
//   CAP_SERVER_URL=https://campuscrush.cc node scripts/android.mjs build release
//   CAP_SERVER_URL=http://localhost:4173           node scripts/android.mjs build debug
//     (an emulator or a phone on USB, after `adb reverse tcp:4173 tcp:4173`)
//
// `sync` writes the offline page and copies the config into the Android
// project; `build` also runs Gradle and prints where the APK landed. A release
// build is signed with the key described in android/keystore.properties (see
// docs/04-operations/DEPLOY_ORACLE.md, "The Android app") and refuses plain http.

import { execFileSync, execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND = join(dirname(fileURLToPath(import.meta.url)), "..");
const ANDROID = join(FRONTEND, "android");
const [command = "sync", variant = "debug"] = process.argv.slice(2);

function fail(message) {
  console.error(`\n[x] ${message}\n`);
  process.exit(1);
}

const serverUrl = process.env.CAP_SERVER_URL;
if (!serverUrl) fail("Set CAP_SERVER_URL to the site the app opens, e.g. https://campuscrush.cc");
let site;
try {
  site = new URL(serverUrl);
} catch {
  fail(`CAP_SERVER_URL is not a URL: ${serverUrl}`);
}
if (!["debug", "release"].includes(variant)) fail(`Unknown variant "${variant}": use debug or release.`);
if (variant === "release" && site.protocol !== "https:") {
  fail("A release build only talks https. Point CAP_SERVER_URL at the deployed site.");
}
// The app needs a secure context: the camera for the live check, and
// crypto.randomUUID for every API request, simply don't exist outside one. On
// http only localhost qualifies, so a test build reaches this computer through
// `adb reverse tcp:4173 tcp:4173` rather than a LAN or 10.0.2.2 address, where
// it would start and then fail every request with "Can't reach Campus Crush".
if (site.protocol === "http:" && !["localhost", "127.0.0.1"].includes(site.hostname)) {
  fail(
    `http://${site.host} is not a secure context, so the camera and the API client won't work. ` +
      "Use https, or http://localhost:<port> with `adb reverse tcp:<port> tcp:<port>`.",
  );
}
if (variant === "release" && !existsSync(join(ANDROID, "keystore.properties"))) {
  fail("android/keystore.properties is missing, so the release can't be signed. See 'The Android app' in DEPLOY_ORACLE.md.");
}

// The version lives in two places that have to agree: build.gradle, which
// stamps the APK, and src/config/app.ts, which is how the site decides whether
// to offer students an update. The site can't read build.gradle — the server's
// clone of the repo has no android/ directory — so this is where the pair is
// checked. Behind, and nobody is ever told the new app exists; ahead, and
// everyone is sent to download a file that isn't on the server yet.
function number(pattern, file, what) {
  const found = pattern.exec(readFileSync(file, "utf8"));
  if (!found) fail(`No ${what} in ${file}`);
  return Number(found[1]);
}
if (variant === "release") {
  const gradle = join(ANDROID, "app", "build.gradle");
  const config = join(FRONTEND, "src", "config", "app.ts");
  const building = number(/versionCode\s+(\d+)/, gradle, "versionCode");
  const announced = number(/LATEST_APK_VERSION_CODE\s*=\s*(\d+)/, config, "LATEST_APK_VERSION_CODE");
  if (building !== announced) {
    fail(
      `versionCode ${building} in android/app/build.gradle, but src/config/app.ts announces ` +
        `${announced}. Set both to the version you are publishing, and raise ` +
        "LATEST_APK_VERSION_NAME with it — then deploy the site once the APK is on the server.",
    );
  }
}

// The page shown when the site can't be reached. The URL is written in, because
// Capacitor shows it in place of the page that failed and "Try again" has to
// know where that was.
const template = readFileSync(join(FRONTEND, "scripts", "offline.html"), "utf8");
mkdirSync(join(FRONTEND, "native-shell"), { recursive: true });
writeFileSync(
  join(FRONTEND, "native-shell", "index.html"),
  template.replaceAll("__SITE_URL__", JSON.stringify(site.origin + "/")),
);

function run(file, args, cwd) {
  const command = [file, ...args].join(" ");
  try {
    // Windows starts .bat files and npx through cmd, which takes one command
    // line; every argument here is a fixed word, so joining them is safe. The
    // project path has a space in it, so files are named relative to `cwd`.
    if (process.platform === "win32") execSync(command, { cwd, stdio: "inherit" });
    else execFileSync(file, args, { cwd, stdio: "inherit" });
  } catch (error) {
    fail(`${command} failed (exit ${error.status ?? "?"}); its output is above.`);
  }
}
run("npx", ["cap", "sync", "android"], FRONTEND);

if (command === "build") {
  // Explicitly relative: Windows may be set not to search the current directory.
  const gradlew = process.platform === "win32" ? ".\\gradlew.bat" : "./gradlew";
  const task = variant === "release" ? "assembleRelease" : "assembleDebug";
  run(gradlew, [task], ANDROID);
  const apk = join(ANDROID, "app", "build", "outputs", "apk", variant, `app-${variant}.apk`);
  if (!existsSync(apk)) fail(`Gradle finished but ${apk} is not there.`);
  console.log(`\n[*] ${apk}\n    opens ${site.origin}`);
} else if (command !== "sync") {
  fail(`Unknown command "${command}": use sync or build.`);
}
