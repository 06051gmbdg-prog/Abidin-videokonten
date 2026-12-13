#!/usr/bin/env node
// Memilih ide dari backlog (atau riset dulu), menulis plan video (naskah + scene), lalu memeriksa fakta.
//   node scripts/write-plan.mjs [--idea <id>]   -> videos/<slug>/plan.json + post.json, cetak SLUG=<slug>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { claude, parseJson, readJson, writeJson, today } from "./lib/claude.mjs";
import { validatePlan, spokenText, VISUALS } from "./lib/plan.mjs";
import { runResearch } from "./research.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKLOG = path.join(ROOT, "ideas/backlog.json");
const cfg = readJson(path.join(ROOT, "config.json"));
const example = readJson(path.join(ROOT, "examples/sample-plan.json"));

export function pickIdea(backlog, id) {
  const fresh = (i) => (Date.now() - new Date(i.researched_at).getTime()) / 864e5 <= 21;
  if (id) return backlog.find((i) => i.id === id);
  return backlog.filter((i) => i.status === "new" && fresh(i)).sort((a, b) => (b.score || 0) - (a.score || 0))[0];
}

const stylePrompt = (idea, feedback) => `Kamu penulis naskah video edukasi pendek vertikal untuk "${cfg.channel.name}". Gaya: pembuka kuat dalam 2 detik, kalimat pendek yang enak DIDENGAR, sapaan "kamu", santai tapi tepat. Video 55-60 detik, total narasi ${cfg.video.targetWords[0]}-${cfg.video.targetWords[1]} kata, 7-9 scene.

IDE: ${idea.topic}${idea.tool ? ` (tool: ${idea.tool})` : ""}
Sudut: ${idea.angle}
Hook awal: ${idea.hook}
FAKTA TERVERIFIKASI (satu-satunya dasar klaim; jangan menambah klaim di luar daftar ini):
${idea.facts.map((f, i) => `${i + 1}. ${f.claim}  [${f.source_url}]`).join("\n")}

STRUKTUR yang dipakai (ikuti urutan bab, tab navigasi di atas layar = "sections", 3-5 kata kapital pendek):
 hook -> APA ITU -> isi inti (daftar/diagram cara kerja) -> CARA/SETUP (hanya jika ada perintah di fakta) -> penutup + ajakan follow & komentar di scene terakhir.

TIPE VISUAL per scene (field "visual"), pilih yang paling pas, variasikan, jangan pakai tipe yang sama dua kali berturut-turut:
- title {big, sub?, chip?}: perangkat berisi nama tool/topik
- repo {url, desc, tags[], name?, meta?}: kartu halaman GitHub/situs resmi. desc & url HARUS dari fakta
- grid {items:[{name, sub?, tag?, cue?}] 2-6, note?}: daftar kartu (cue = kata narasi saat kartu muncul)
- flow {from, fromSub?, via, to:[2-5 nama]}: diagram alur sederhana
- terminal {title?, lines:[{text, dim?}] 1-6, note?}: perintah/prompt, HANYA yang tertulis di fakta
- stat {value, label, sub?}: satu angka besar, hanya jika angkanya ada di fakta
- compare {left:{title,items[1-4]}, right:{title,items[1-4]}}: sebelum/sesudah
- steps {items:[2-5 kalimat pendek]}
- kinetic {word (maks 12 huruf), sub?}: satu kata kunci raksasa
- cta {sub?}: SELALU tipe scene terakhir (kartu follow + komentar)

ATURAN KERAS:
- Setiap scene: {"section","theme":"cream|navy|purple","label":"teks kecil mono 2-4 kata","narration","visual"}. Tema berselang-seling, purple maksimal 1 kali.
- Narasi ditulis seperti diucapkan: tanpa URL, tanpa simbol, singkatan dibaca natural (mis. "ai" ditulis "AI", "LLM" ditulis "L L M"). Tandai 1-2 kata kunci per scene dengan *tanda bintang* (kata aksen, tidak dibacakan).
- Kalimat hook di scene 1 tidak boleh bernada klik-umpan kosong; harus janji yang dipenuhi video.
- Dilarang: harga, diskon, "dijamin", janji uang/hasil pasti, klaim yang tidak ada di fakta, ajakan follow selain di scene terakhir.
- Jika ada keterbatasan/lisensi/syarat penting di fakta, sebutkan singkat (jujur, bukan hype).
- "sources" = daftar sumber yang dipakai (title,url) dari fakta. "caption" = 2-4 baris (hook, poin utama, pertanyaan ke penonton), tanpa hashtag dan tanpa harga.
- "slug" kebab-case ASCII maks 40; "tool" = nama tool/topik pendek untuk kartu penutup (maks 14 huruf).

Balas HANYA JSON valid dengan skema persis seperti contoh ini (isi contoh hanya menunjukkan bentuk, bukan topiknya):
${JSON.stringify({ ...example, scenes: example.scenes.slice(0, 2) })}
${feedback ? `\nPERBAIKAN dari percobaan sebelumnya (wajib diperbaiki): ${feedback}\n` : ""}Tipe visual yang sah: ${VISUALS.join(", ")}.`;

async function factCheck(plan, idea) {
  const t = await claude({
    model: cfg.model, maxTokens: 1500,
    prompt: `Kamu pemeriksa fakta. Bandingkan SEMUA klaim faktual di naskah dan teks visual dengan daftar fakta terverifikasi. Klaim yang tidak didukung daftar fakta (angka, nama fitur, perintah, lisensi, status gratis, perbandingan) = masalah. Opini/ajakan/penjelasan umum yang tidak menyatakan fakta baru boleh.
FAKTA:\n${idea.facts.map((f, i) => `${i + 1}. ${f.claim}`).join("\n")}
NASKAH: ${spokenText(plan)}
VISUAL: ${JSON.stringify(plan.scenes.map((s) => s.visual))}
Balas HANYA JSON: {"ok":true|false,"issues":["maks 3 butir singkat"]}`,
  });
  try { return parseJson(t); } catch { return { ok: false, issues: ["pemeriksa fakta tidak memberi JSON"] }; }
}

export async function writePlan({ id } = {}) {
  let backlog = readJson(BACKLOG, []);
  let idea = pickIdea(backlog, id);
  if (!idea) { console.log("backlog kosong/basi -> riset dulu"); backlog = await runResearch(); idea = pickIdea(backlog, id); }
  if (!idea) throw new Error("tidak ada ide yang lolos riset");
  console.log(`ide: ${idea.topic} (${idea.id})`);
  let plan, feedback = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      plan = parseJson(await claude({ model: cfg.model, prompt: stylePrompt(idea, feedback), maxTokens: 6000 }));
      const errs = validatePlan(plan, cfg);
      if (errs.length) throw new Error(errs.join("; "));
      const fc = await factCheck(plan, idea);
      if (!fc.ok) throw new Error(`pemeriksa fakta: ${(fc.issues || []).join("; ")}`);
      break;
    } catch (e) { console.error(`percobaan ${attempt} gagal: ${e.message}`); feedback = e.message; plan = null; }
  }
  if (!plan) throw new Error("gagal menulis plan yang lolos validasi + pemeriksaan fakta (3 percobaan)");

  const slug = `${today().replace(/-/g, "")}-${plan.slug}`;
  const dir = path.join(ROOT, "videos", slug);
  fs.mkdirSync(dir, { recursive: true });
  plan.slug = slug; plan.idea_id = idea.id;
  writeJson(path.join(dir, "plan.json"), plan);
  const tags = plan.hashtags.map((h) => "#" + h.replace(/^#/, "")).join(" ");
  const sources = plan.sources.map((s) => `- ${s.title}: ${s.url}`).join("\n");
  writeJson(path.join(dir, "post.json"), {
    title: plan.title.slice(0, 95),
    caption: `${plan.caption.trim()}\n\nSumber:\n${sources}\n\n${cfg.channel.disclosure}\n\n${tags} #abidinai`,
  });
  idea.status = "used"; idea.used_slug = slug;
  writeJson(BACKLOG, backlog);
  console.log(`SLUG=${slug}`);
  return { slug, dir, plan };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const i = process.argv.indexOf("--idea");
  await writePlan({ id: i >= 0 ? process.argv[i + 1] : undefined });
}
