#!/usr/bin/env node
// Alur harian: ide (riset AI) -> plan -> suara -> render -> (opsional) push + jadwal Buffer -> catat riwayat.
//   node scripts/daily.mjs                         # alur penuh (butuh ANTHROPIC_API_KEY, BUFFER_TOKEN)
//   node scripts/daily.mjs --no-publish            # sampai render saja (mp4 di out/<slug>/video.mp4)
//   node scripts/daily.mjs --plan p.json --fake-voice --no-publish   # uji tanpa jaringan
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readJson, writeJson, today } from "./lib/claude.mjs";
import { validatePlan } from "./lib/plan.mjs";
import { writePlan } from "./write-plan.mjs";
import { makeVoice } from "./make-voice.mjs";
import { pushRender, waitUrl, scheduleBuffer } from "./publish.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const a = process.argv.slice(2);
const flag = (n) => a.includes(`--${n}`);
const opt = (n) => { const i = a.indexOf(`--${n}`); return i >= 0 ? a[i + 1] : undefined; };
const cfg = readJson("config.json");

let plan, planPath;
if (opt("plan")) {
  planPath = opt("plan"); plan = readJson(planPath);
  const errs = validatePlan(plan, cfg);
  if (errs.length && !flag("fake-voice")) throw new Error("plan tidak valid:\n - " + errs.join("\n - "));
  if (errs.length) console.warn("PERINGATAN validasi (diabaikan di mode uji):\n - " + errs.join("\n - "));
} else {
  const r = await writePlan({ id: opt("idea") });
  plan = r.plan; planPath = path.join(r.dir, "plan.json");
}
const slug = plan.slug;
const outDir = opt("out") || path.join("out", slug);
fs.mkdirSync(outDir, { recursive: true });

const v = makeVoice(plan, cfg, outDir, { fake: flag("fake-voice") });
const mp4 = path.join(outDir, "video.mp4");
execFileSync("node", ["scripts/render.mjs", "--plan", planPath, "--timeline", v.timeline, "--audio", v.mp3, "--out", mp4], { stdio: "inherit" });
execFileSync("node", ["scripts/render.mjs", "--plan", planPath, "--timeline", v.timeline, "--out", path.join(outDir, "cover.mp4"), "--frames", "1.4"], { stdio: "inherit" });
fs.copyFileSync(path.join(outDir, "frames", "t1_4.png"), path.join(outDir, "cover.png"));

const dur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp4]).toString());
const mb = fs.statSync(mp4).size / 1e6;
console.log(`video: ${dur.toFixed(1)}s, ${mb.toFixed(1)} MB -> ${mp4}`);
if (dur > 90 || mb > 90) throw new Error("video melebihi batas Reels (90 dtk / 90 MB)");
if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `slug=${slug}\nmp4=${mp4}\n`);

if (flag("no-publish")) { console.log("--no-publish: selesai tanpa jadwal."); process.exit(0); }

const post = readJson(path.join(path.dirname(planPath), "post.json"));
const url = pushRender(cfg, slug, mp4, path.join(outDir, "cover.png"));
await waitUrl(url);
const { done, failed } = await scheduleBuffer(cfg, post, url);
const hist = readJson("data/history.json", []);
hist.push({ date: today(), slug, topic: plan.topic, idea_id: plan.idea_id, posts: done, failed });
writeJson("data/history.json", hist);
if (failed.length) { console.error(`${slug}: ${done.length} target berhasil, ${failed.length} gagal: ${failed.map((f) => f.target).join(", ")}`); process.exit(done.length ? 2 : 1); }
console.log(`selesai: ${slug} terjadwal ke ${done.map((x) => x.target).join(", ")}.`);
