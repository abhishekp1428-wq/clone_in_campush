// Cuts the logo out of its white background for use on the film's dark frames.
// The background is found by flooding in from the edges (so the white shine on
// the heart, which is enclosed by pink, stays opaque); the soft pixels along
// the edge get their alpha un-mixed from white so there is no pale fringe.
//
//   node scripts/logo.mjs public/reference/logo-original.png public/media/logo.png
import { execFileSync } from "node:child_process";

const [input = "public/reference/logo-original.png", output = "public/media/logo.png"] = process.argv.slice(2);
const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", input]).toString().trim();
const [W, H] = probe.split(",").map(Number);
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", input, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 30 });

const idx = (x, y) => (y * W + x) * 4;
const isPaper = (i) => {
  const r = raw[i], g = raw[i + 1], b = raw[i + 2];
  return Math.min(r, g, b) >= 226 && Math.max(r, g, b) - Math.min(r, g, b) <= 26;
};

// 1. flood the white background in from the border
const bg = new Uint8Array(W * H);
const stack = [];
for (let x = 0; x < W; x++) stack.push([x, 0], [x, H - 1]);
for (let y = 0; y < H; y++) stack.push([0, y], [W - 1, y]);
while (stack.length) {
  const [x, y] = stack.pop();
  if (x < 0 || y < 0 || x >= W || y >= H) continue;
  const p = y * W + x;
  if (bg[p] || !isPaper(idx(x, y))) continue;
  bg[p] = 1;
  stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
}

// 2. an edge band: pixels within 3 px of the background
const band = new Uint8Array(W * H);
const R = 3;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const p = y * W + x;
    if (bg[p]) continue;
    search: for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H && bg[yy * W + xx]) {
          band[p] = 1;
          break search;
        }
      }
    }
  }
}

// 3. alpha: background clear, interior solid, edge un-mixed from white
const out = Buffer.alloc(W * H * 4);
for (let p = 0; p < W * H; p++) {
  const i = p * 4;
  const r = raw[i], g = raw[i + 1], b = raw[i + 2];
  if (bg[p]) {
    out[i + 3] = 0;
    continue;
  }
  if (!band[p]) {
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = 255;
    continue;
  }
  const a = Math.max((255 - r) / 255, (255 - g) / 255, (255 - b) / 255, 0.001);
  const alpha = Math.min(1, a / 0.92);
  const un = (c) => Math.max(0, Math.min(255, Math.round(255 - (255 - c) / alpha)));
  out[i] = un(r); out[i + 1] = un(g); out[i + 2] = un(b);
  out[i + 3] = Math.round(alpha * 255);
}

execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${W}x${H}`, "-i", "-", "-frames:v", "1", output], { input: out });
console.log(`logo cut out → ${output} (${W}×${H})`);
