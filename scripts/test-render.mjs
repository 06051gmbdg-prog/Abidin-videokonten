#!/usr/bin/env node
// Uji cepat tanpa jaringan: node scripts/test-render.mjs [plan.json] [--frames 1,5,12] -> suara palsu + frame PNG / video.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { makeVoice } from "./make-voice.mjs";
import { validatePlan } from "./lib/plan.mjs";

const a = process.argv.slice(2);
const planPath = a.find((x) => x.endsWith(".json")) || "examples/sample-plan.json";
const fi = a.indexOf("--frames");
const cfg = JSON.parse(fs.readFileSync("config.json", "utf8"));
const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
const errs = validatePlan(plan, cfg);
if (errs.length) console.warn("PERINGATAN validasi:\n - " + errs.join("\n - "));
const dir = path.join("out", "test");
const v = makeVoice(plan, cfg, dir, { fake: true });
const common = ["scripts/render.mjs", "--plan", planPath, "--timeline", v.timeline];
if (fi >= 0) execFileSync("node", [...common, "--out", path.join(dir, "video.mp4"), "--frames", a[fi + 1]], { stdio: "inherit" });
else execFileSync("node", [...common, "--audio", v.mp3, "--out", path.join(dir, "video.mp4")], { stdio: "inherit" });
