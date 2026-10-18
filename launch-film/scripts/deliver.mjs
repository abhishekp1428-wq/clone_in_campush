// Makes the delivery versions from the 9:16 master:
//   1:1  — the centre square (every headline and the lockup sit inside it)
//   16:9 — the vertical film centred on a softly blurred, darkened copy of itself
//
//   node scripts/deliver.mjs out/campus-crush-launch-9x16.mp4
import { execFileSync } from "node:child_process";
import path from "node:path";

const master = process.argv[2] ?? "out/campus-crush-launch-9x16.mp4";
const dir = path.dirname(master);
const run = (args) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
const video = ["-c:v", "libx264", "-preset", "slow", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart"];
const audio = ["-c:a", "aac", "-b:a", "256k"];

run(["-i", master, "-vf", "crop=1080:1080:0:420", ...video, ...audio, path.join(dir, "campus-crush-launch-1x1.mp4")]);
run([
  "-i",
  master,
  "-filter_complex",
  "[0:v]split[bg][fg];" +
    "[bg]scale=1920:-2,crop=1920:1080,gblur=sigma=48,eq=brightness=-0.18:saturation=0.9[b];" +
    "[fg]scale=-2:1080[f];" +
    "[b][f]overlay=(W-w)/2:0",
  ...video,
  ...audio,
  path.join(dir, "campus-crush-launch-16x9.mp4"),
]);
console.log("1:1 and 16:9 versions written next to the master.");
