/**
 * Two checks on a production build.
 *
 * 1. What the installed app downloads at first open stays inside its budget.
 *    The Android app loads the live site, so every byte of JavaScript at start-up
 *    comes down a budget phone's mobile data before the first screen shows. It is
 *    measured from the build's own import graph (no browser needed): the entry
 *    chunk, everything it imports statically, and the two chunks the app starts
 *    fetching at launch (App.tsx), each with what it imports statically.
 *
 * 2. Every lazily-imported chunk loads in a real browser.
 *
 *    Unit tests run in jsdom against source modules, and the browser tests run
 *    against the dev server, which doesn't bundle. So nothing exercised what the
 *    bundler actually emits — and a chunking rule once split TensorFlow away from
 *    `long`, a CommonJS dependency it calls while it loads. The two chunks ended
 *    up importing each other, so the sign-up camera check died with "u is not a
 *    function" for every student, on every device, while every test stayed green.
 *
 *    Importing a chunk is exactly what the app does at `lazy(() => import(…))`, so
 *    if it can't evaluate on its own, this fails here instead of on a phone.
 *
 * Run after `npm run build`:  node scripts/check-bundle.mjs
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { chromium } from "playwright";

const DIST = "dist/assets";

/**
 * What the app may download, gzip, before it shows anything: what the build reaches
 * today plus 5%, so growth has to be argued for. (It was 636 kB before hls.js, the
 * question decks and most screens left the first download.)
 */
const FIRST_OPEN_BUDGET_KB = 294;
/** The chunks App.tsx starts fetching at launch, whatever the surface: the app's shell and its screens. */
const STARTED_AT_LAUNCH = ["InstalledApp", "AppScreens"];
const PORT = 4178;
// "localhost", not 127.0.0.1: vite preview listens on ::1 as well, and on
// Windows the two names don't always reach the same socket.
const ORIGIN = `http://localhost:${PORT}`;

/** `import "./a.js"`, `import { x } from "./a.js"` and `export * from "./a.js"`, as the bundler writes them. */
const STATIC_IMPORT = /\b(?:import|export)\s*(?:[\w$*{][^;"'`()]*?\sfrom\s*|\*\s*from\s*|\{[^}]*\}\s*from\s*|)["']\.\/([^"']+\.js)["']/g;

/** Every chunk the installed app downloads at first open, with its size gzipped, in kB. */
function firstOpen() {
  const html = readFileSync("dist/index.html", "utf8");
  const entry = /<script type="module"[^>]*\ssrc="\/assets\/([^"]+\.js)"/.exec(html)?.[1];
  if (!entry) throw new Error("dist/index.html has no module script to start from");

  const sources = new Map();
  const read = (file) => {
    if (!sources.has(file)) sources.set(file, readFileSync(join(DIST, file), "utf8"));
    return sources.get(file);
  };
  const launched = STARTED_AT_LAUNCH.map((name) => {
    const file = readdirSync(DIST).find((candidate) => candidate.startsWith(`${name}-`) && candidate.endsWith(".js"));
    if (!file || !read(entry).includes(`./${file}`)) {
      throw new Error(`${entry} doesn't fetch ${name} at launch any more: update STARTED_AT_LAUNCH to what App.tsx starts`);
    }
    return file;
  });

  const chunks = new Set();
  const visit = (file) => {
    if (chunks.has(file)) return;
    chunks.add(file);
    for (const match of read(file).matchAll(STATIC_IMPORT)) visit(match[1]);
  };
  for (const file of [entry, ...launched]) visit(file);
  return [...chunks]
    .map((file) => ({ file, kb: gzipSync(read(file), { level: 9 }).length / 1000 }))
    .sort((a, b) => b.kb - a.kb);
}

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

const opening = firstOpen();
const openingKb = opening.reduce((sum, chunk) => sum + chunk.kb, 0);
const [biggest] = opening;
console.log(
  `First open: ${openingKb.toFixed(1)} kB gzip of JavaScript in ${opening.length} files (budget ${FIRST_OPEN_BUDGET_KB} kB). ` +
    `Biggest: ${biggest.file}, ${biggest.kb.toFixed(1)} kB.`,
);
const overBudget = openingKb > FIRST_OPEN_BUDGET_KB;
if (overBudget) {
  console.error(
    `\nThe app's first download is ${(openingKb - FIRST_OPEN_BUDGET_KB).toFixed(1)} kB over its budget. The biggest chunks in it:\n`,
  );
  for (const { file, kb } of opening.slice(0, 5)) console.error(`  ${kb.toFixed(1).padStart(7)} kB  ${file}`);
  console.error(
    "\nA screen, a library or a deck imported statically from the app's start-up lands here. Load it\n" +
      "on demand (lazy() for a screen, import() for a library or data) so it arrives when it is used.\n",
  );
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

if (overBudget) process.exitCode = 1;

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
