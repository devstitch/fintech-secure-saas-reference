/**
 * Voice clips for the demo narration (edge-tts neural voice). Clips are cached by text hash under
 * the private demo folder, so only changed lines are regenerated. Narration text is demo copy only
 * (no secrets, no personal data); it is sent to Microsoft's online TTS service by edge-tts.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NARRATION, type BeatId } from "./narration";

export const VOICE = process.env.DEMO_VOICE ?? "en-US-AndrewNeural";
export const DEMO_DIR = path.resolve(process.cwd(), "../secureflow-fintech-private/demo");
const CACHE = path.join(DEMO_DIR, "tts-cache");

export type Clip = { id: BeatId; file: string; durationMs: number };

function clipPath(text: string): string {
  const h = createHash("sha256").update(`${VOICE}|-4%|${text}`).digest("hex").slice(0, 16);
  return path.join(CACHE, `${h}.mp3`);
}

function durationMs(file: string): number {
  const out = execFileSync(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { encoding: "utf8" },
  );
  return Math.round(Number(out.trim()) * 1000);
}

export function ensureClip(id: BeatId): Clip {
  const text = NARRATION[id];
  const file = clipPath(text);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(CACHE, { recursive: true });
    execFileSync(
      "python",
      ["-m", "edge_tts", "--voice", VOICE, "--rate=-4%", "--text", text, "--write-media", file],
      { stdio: ["ignore", "ignore", "inherit"] },
    );
  }
  return { id, file, durationMs: durationMs(file) };
}

/** Generate every clip up front so recording never waits on the network. */
export function prepareAll(): Map<BeatId, Clip> {
  const clips = new Map<BeatId, Clip>();
  const ids = Object.keys(NARRATION) as BeatId[];
  ids.forEach((id, i) => {
    clips.set(id, ensureClip(id));
    process.stdout.write(`\rvoice ${i + 1}/${ids.length}`);
  });
  process.stdout.write("\n");
  return clips;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]).endsWith(path.join("demo", "voice.ts"));
if (isMain) {
  const clips = prepareAll();
  const total = [...clips.values()].reduce((s, c) => s + c.durationMs, 0);
  console.log(`${clips.size} clips, ${(total / 60000).toFixed(1)} min of narration`);
}
