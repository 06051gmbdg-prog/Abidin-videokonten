// Membuat suara + timeline untuk sebuah plan. Mode --fake-voice (tanpa jaringan): audio senyap + timing sintetis untuk uji render.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { spokenText } from "./lib/plan.mjs";
import { buildTimeline } from "./lib/timeline.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const probe = (f) => parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());

export function makeVoice(plan, cfg, outDir, { fake = false } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const txt = path.join(outDir, "voice.txt"), mp3 = path.join(outDir, "voice.mp3"), wj = path.join(outDir, "voice.words.json");
  const text = spokenText(plan);
  fs.writeFileSync(txt, text + "\n");
  if (fake) {
    const toks = text.split(/\s+/), per = 0.37; // ~2.7 kata/detik
    const words = toks.map((w, i) => ({ text: w, start: +(i * per).toFixed(3), end: +(i * per + per * 0.8).toFixed(3) }));
    fs.writeFileSync(wj, JSON.stringify(words, null, 1));
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `anullsrc=r=44100:cl=mono`, "-t", String(toks.length * per + 0.3), "-q:a", "9", mp3]);
  } else {
    execFileSync("python3", [path.join(HERE, "voice.py"), txt, mp3, wj, "--voice", cfg.voice.edge, "--rate", cfg.voice.rate], { stdio: "inherit" });
  }
  const words = JSON.parse(fs.readFileSync(wj, "utf8"));
  const dur = probe(mp3);
  const tl = buildTimeline(plan, words, dur);
  fs.writeFileSync(path.join(outDir, "timeline.json"), JSON.stringify(tl));
  console.log(`suara ${dur.toFixed(1)}s, total video ${tl.total}s, kecocokan kata ${(tl.matchRatio * 100).toFixed(0)}%`);
  if (tl.total > cfg.video.maxSeconds) throw new Error(`durasi ${tl.total}s melebihi batas ${cfg.video.maxSeconds}s: persingkat naskah`);
  if (!fake && tl.matchRatio < 0.8) throw new Error(`kecocokan kata TTS hanya ${(tl.matchRatio * 100).toFixed(0)}%: sinkronisasi tidak bisa dipercaya`);
  return { mp3, timeline: path.join(outDir, "timeline.json") };
}
