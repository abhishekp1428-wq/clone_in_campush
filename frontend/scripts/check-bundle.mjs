/**
 * Loads every lazily-imported chunk of a production build in a real browser.
 *
 * Unit tests run in jsdom against source modules, and the browser tests run
 * against the dev server, which doesn't bundle. So nothing exercised what the
 * bundler actually emits — and a chunking rule once split TensorFlow away from
 * `long`, a CommonJS dependency it calls while it loads. The two chunks ended
 * up importing each other, so the sign-up camera check died with "u is not a
 * function" for every student, on every device, while every test stayed green.
 *
 * Importing a chunk is exactly what the app does at `lazy(() => import(…))`, so
 * if it can't evaluate on its own, this fails here instead of on a phone.
 *
 * Run after `npm run build`:  node scripts/check-bundle.mjs
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const DIST = "dist/assets";
const PORT = 4178;
// "localhost", not 127.0.0.1: vite preview listens on ::1 as well, and on
// Windows the two names don't always reach the same socket.
const ORIGIN = `http://localhost:${PORT}`;

/** The chunks the app fetches on demand, as the bundler wrote them. */
function lazyChunks() {
  const found = new Set();
  for (const file of readdirSync(DIST).filter((name) => name.endsWith(".js"))) {
    const source = readFileSync(join(DIST, file), "utf8");
    // Rolldown writes these with backticks; other builds use quotes.
    for (const match of source.matchAll(/import\(\s*["'`]\.\/([^"'`]+\.js)["'`]\s*\)/g)) {
      found.add(match[1]);
    }
  }
  return [...found].sort();
}

async function reachable(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
}

const chunks = lazyChunks();
if (chunks.length === 0) {
  console.error("No lazily-imported chunks found in dist/assets — did the build run?");
  process.exit(1);
}

// Node itself, not npx: a .cmd shim can't be spawned without a shell on Windows.
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "preview", "--port", String(PORT), "--strictPort"],
  { stdio: "ignore" },
);
let browser;
let failures = [];

try {
  if (!(await reachable(`${ORIGIN}/`))) throw new Error(`vite preview never answered on ${ORIGIN}`);

  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${ORIGIN}/`, { waitUntil: "load" });

  for (const chunk of chunks) {
    const problem = await page.evaluate(async (name) => {
      try {
        await import(/* @vite-ignore */ `/assets/${name}`);
        return null;
      } catch (error) {
        return error?.message ?? String(error);
      }
    }, chunk);
    if (problem) failures.push(`${chunk}: ${problem}`);
  }
} finally {
  await browser?.close();
  server.kill();
}

if (failures.length > 0) {
  console.error(`\n${failures.length} of ${chunks.length} lazy chunks fail to load:\n`);
  for (const failure of failures) console.error(`  ${failure}`);
  console.error(
    "\nA chunk that can't evaluate on its own crashes the screen that imports it.\n" +
      "Usually a codeSplitting group in vite.config.ts has split a package from a\n" +
      "dependency it uses at module scope, leaving the two chunks importing each other.\n",
  );
  process.exit(1);
}

console.log(`All ${chunks.length} lazy chunks load in a browser.`);
