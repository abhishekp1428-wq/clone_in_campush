// Renders preview frames at chosen times: node scripts/stills.mjs 3.6 7.9 13.8 …
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import { mkdirSync } from "node:fs";
import path from "node:path";

const times = process.argv.slice(2).map(Number);
const outDir = path.resolve("out/stills");
mkdirSync(outDir, { recursive: true });

const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), publicDir: path.resolve("public") });
const composition = await selectComposition({ serveUrl, id: "CampusCrushLaunch" });
for (const seconds of times) {
  const frame = Math.min(composition.durationInFrames - 1, Math.round(seconds * composition.fps));
  const output = path.join(outDir, `t${seconds.toFixed(2)}.png`);
  const started = Date.now();
  await renderStill({ composition, serveUrl, output, frame, chromiumOptions: { gl: "angle" }, scale: 0.5 });
  console.log(`${seconds.toFixed(2)}s → ${output} (${Date.now() - started} ms)`);
}
