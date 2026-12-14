#!/usr/bin/env node
// Uji integrasi tanpa jaringan/API key asli: server Anthropic tiruan -> riset -> pilih ide -> tulis plan -> cek fakta -> suara palsu -> render.
//   node scripts/test-pipeline.mjs
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = async (cmd, args, opts = {}) => { const r = await promisify(execFile)(cmd, args, { ...opts, encoding: "utf8", maxBuffer: 1 << 26 }); if (opts.show) process.stdout.write(r.stdout.split("\n").filter((l) => !l.startsWith("frame ")).join("\n")); return r.stdout; };
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(ROOT);
const sample = JSON.parse(fs.readFileSync("examples/sample-plan.json", "utf8"));
const calls = [];
const reply = (text) => ({ id: "msg_x", type: "message", role: "assistant", content: [{ type: "text", text }], stop_reason: "end_turn" });

const server = http.createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    const prompt = JSON.parse(b).messages[0].content;
    let out;
    if (prompt.includes("periset konten")) { calls.push("research"); out = JSON.stringify({ ideas: [{ topic: "Belajar dengan AI tanpa menyalin", tool: "AI Tutor", pillar: "tips-ai", hook: "Kamu pakai AI cuma buat menyalin?", angle: "AI sebagai penguji", why_now: "uji", score: 8, facts: [{ claim: "a", source_url: "https://example.org/a" }, { claim: "b", source_url: "https://example.org/b" }, { claim: "c", source_url: "https://example.org/c" }], sources: [{ title: "Contoh", url: "https://example.org/a" }] }] }); }
    else if (prompt.includes("penulis naskah")) { calls.push("write"); out = "```json\n" + JSON.stringify({ ...sample, slug: "tes-pipeline" }) + "\n```"; }
    else if (prompt.includes("pemeriksa fakta")) { calls.push("factcheck"); out = '{"ok":true,"issues":[]}'; }
    else out = "{}";
    res.setHeader("content-type", "application/json"); res.end(JSON.stringify(reply(out)));
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const env = { ...process.env, ANTHROPIC_API_KEY: "test", ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}` };

const keep = ["ideas/backlog.json", "data/history.json"].map((f) => [f, fs.readFileSync(f, "utf8")]);
let slugDir;
fs.writeFileSync("ideas/backlog.json", "[]\n"); // uji memakai backlog kosong sementara; isi asli dipulihkan di finally
try {
  const out = await run("node", ["scripts/write-plan.mjs"], { env });
  console.log(out.trim());
  const slug = out.match(/SLUG=(\S+)/)?.[1];
  if (!slug) throw new Error("SLUG tidak tercetak");
  slugDir = path.join("videos", slug);
  for (const f of ["plan.json", "post.json"]) if (!fs.existsSync(path.join(slugDir, f))) throw new Error(`${f} tidak dibuat`);
  const post = JSON.parse(fs.readFileSync(path.join(slugDir, "post.json"), "utf8"));
  if (!/Sumber:/.test(post.caption) || !/AI/.test(post.caption)) throw new Error("caption tanpa sumber/disclosure");
  const backlog = JSON.parse(fs.readFileSync("ideas/backlog.json", "utf8"));
  if (backlog[0].status !== "used") throw new Error("ide tidak ditandai used");
  console.log("alur API:", calls.join(" -> "));
  if (calls.join() !== "research,write,factcheck") throw new Error("urutan panggilan tidak sesuai");
  await run("node", ["scripts/daily.mjs", "--plan", path.join(slugDir, "plan.json"), "--fake-voice", "--no-publish", "--out", "out/pipeline-test"], { env, show: true });
  console.log("LULUS");
} finally {
  server.close();
  for (const [f, c] of keep) fs.writeFileSync(f, c);
  if (slugDir) fs.rmSync(slugDir, { recursive: true, force: true });
}
