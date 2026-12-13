#!/usr/bin/env node
// Render: halaman HTML deterministik (render/page.html) -> screenshot per frame via Playwright -> ffmpeg (+ audio).
//   node scripts/render.mjs --plan videos/<slug>/plan.json --timeline out/<slug>/timeline.json --audio out/<slug>/voice.mp3 --out out/<slug>/video.mp4
//   Opsi: --frames "0,10,20" (waktu detik, simpan PNG untuk pengecekan visual), --fps 30
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, "config.json"), "utf8"));
const plan = JSON.parse(fs.readFileSync(opt("plan"), "utf8"));
const TL = JSON.parse(fs.readFileSync(opt("timeline"), "utf8"));
const out = opt("out", "out/video.mp4");
const audio = opt("audio");
const FPS = +opt("fps", cfg.video.fps);
const SHOTS = opt("frames");
fs.mkdirSync(path.dirname(out), { recursive: true });

const presDir = path.join(ROOT, "assets/presenter");
const pres = fs.existsSync(presDir) ? fs.readdirSync(presDir).filter((f) => /\.png$/i.test(f)).sort()[0] : null;

const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--disable-lcd-text"] });
const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
page.on("pageerror", (e) => { console.error("PAGE ERROR:", e.message); process.exitCode = 1; });
page.on("console", (m) => { if (m.type() === "error") console.error("console:", m.text()); });
await page.addInitScript(({ TL, plan, channel, pres }) => { window.__TL = TL; window.__PLAN = plan; window.__CHANNEL = channel; window.__PRESENTER = pres; }, { TL, plan, channel: cfg.channel, pres: pres ? pathToFileURL(path.join(presDir, pres)).href : null });
await page.goto(pathToFileURL(path.join(ROOT, "render/page.html")).href);
await page.waitForFunction(() => window.__ready === true);
await page.evaluate(() => document.fonts.ready);

if (SHOTS) {
  const dir = path.join(path.dirname(out), "frames"); fs.mkdirSync(dir, { recursive: true });
  for (const t of SHOTS.split(",").map(Number)) { await page.evaluate((x) => window.seek(x), t); await page.screenshot({ path: path.join(dir, `t${String(t).replace(".", "_")}.png`) }); }
  console.log(`frame disimpan di ${dir}`); await browser.close(); process.exit(process.exitCode || 0);
}

const frames = Math.round(TL.total * FPS);
const ff = ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-"];
if (audio) ff.push("-i", audio);
ff.push("-vf", "scale=1080:1920:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-r", String(FPS));
if (audio) ff.push("-c:a", "aac", "-b:a", "160k", "-af", `adelay=${Math.round(TL.lead * 1000)}:all=1,apad`);
ff.push("-t", String(TL.total), "-movflags", "+faststart", out);
const enc = spawn("ffmpeg", ff, { stdio: ["pipe", "inherit", "inherit"] });
const done = new Promise((res, rej) => { enc.on("close", (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}`)))); enc.stdin.on("error", () => {}); });

const t0 = Date.now();
for (let f = 0; f < frames; f++) {
  await page.evaluate((x) => window.seek(x), f / FPS);
  const buf = await page.screenshot({ type: "jpeg", quality: 92 });
  if (!enc.stdin.write(buf)) await new Promise((r) => enc.stdin.once("drain", r));
  if (f % 150 === 0) console.log(`frame ${f}/${frames} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
enc.stdin.end();
await done; await browser.close();
console.log(`selesai: ${out} (${TL.total}s, ${frames} frame, ${((Date.now() - t0) / 1000).toFixed(0)}s render)`);
