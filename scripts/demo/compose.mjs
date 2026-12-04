/**
 * Mux the recorded demo video with its narration clips (timeline.json from record-demo.ts).
 * Each clip is delayed to the moment its beat started, mixed into one track, and the result is
 * encoded as H.264/AAC MP4 next to the recording.
 *
 *   node scripts/demo/compose.mjs <run-dir>
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const runDir = process.argv[2];
if (!runDir) {
  console.error("usage: node scripts/demo/compose.mjs <run-dir>");
  process.exit(2);
}
const { video, cues } = JSON.parse(fs.readFileSync(path.join(runDir, "timeline.json"), "utf8"));
if (!video || !fs.existsSync(video)) throw new Error("recorded video not found");

const inputs = ["-i", video];
const filters = [];
cues.forEach((c, i) => {
  inputs.push("-i", c.file);
  const at = Math.max(0, Math.round(c.atMs));
  filters.push(`[${i + 1}:a]adelay=${at}|${at},aresample=48000[a${i}]`);
});
const mix = cues.map((_, i) => `[a${i}]`).join("");
filters.push(`${mix}amix=inputs=${cues.length}:normalize=0:dropout_transition=0,volume=1.0[aout]`);

const filterFile = path.join(runDir, "filter.txt");
fs.writeFileSync(filterFile, filters.join(";\n"));
const out = path.join(runDir, "fintech-secure-saas-demo.mp4");
execFileSync(
  "ffmpeg",
  [
    "-y", "-loglevel", "error", "-stats",
    ...inputs,
    "-/filter_complex", filterFile,
    "-map", "0:v", "-map", "[aout]",
    "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
    out,
  ],
  { stdio: "inherit" },
);
const dur = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", out], { encoding: "utf8" });
console.log(`\n${out}\nduration ${(Number(dur) / 60).toFixed(1)} min, ${cues.length} narration cues`);
