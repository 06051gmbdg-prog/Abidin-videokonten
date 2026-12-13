#!/usr/bin/env node
// Riset ide konten dengan AI + pencarian web. Hasil: ideas/backlog.json (ide + fakta terverifikasi + sumber).
//   node scripts/research.mjs [--count 8]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { claude, parseJson, readJson, writeJson, today } from "./lib/claude.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BACKLOG = path.join(ROOT, "ideas/backlog.json");
const HISTORY = path.join(ROOT, "data/history.json");

export async function runResearch({ count = 6 } = {}) {
  const cfg = readJson(path.join(ROOT, "config.json"));
  const backlog = readJson(BACKLOG, []);
  const hist = readJson(HISTORY, []);
  const seen = [...backlog.map((i) => i.topic), ...hist.map((h) => h.topic)].slice(-80);
  const pillars = readJson(path.join(ROOT, "ideas/pillars.json"), []);
  const prompt = `Kamu periset konten untuk channel edukasi teknologi/AI berbahasa Indonesia "${cfg.channel.name}" (video vertikal 55-60 detik, penonton: pelajar, mahasiswa, pekerja pemula, pemula coding).
Tanggal hari ini: ${today()}.

TUGAS: gunakan pencarian web untuk menemukan ${count} ide video yang sedang relevan/naik minggu ini atau evergreen bernilai tinggi. Pilar konten:
${pillars.map((p) => `- ${p.id}: ${p.desc}`).join("\n")}

Syarat tiap ide:
- Tool/repo/layanan benar-benar ada dan kamu buka halaman resminya (GitHub/docs/situs resmi) lewat pencarian. Catat apakah gratis/open source dan lisensinya HANYA jika tertulis di sumber.
- "facts" berisi 4-5 klaim pendek (singkat) yang tertulis di halaman sumber (bukan dugaan), masing-masing dengan source_url. Jangan memuat angka bintang/pengguna/harga kecuali tertulis jelas di sumber.
- Untuk ide konsep/tips (tanpa tool), facts berasal dari sumber tepercaya (dokumentasi, riset, media mapan).
- Hindari topik: politik, berita kriminal, klaim kesehatan/keuangan/hukum, apapun yang menjanjikan uang cepat, alat bajakan, cheat/crack, penipuan, scraping data pribadi.
- Hindari topik yang sudah dipakai:
${seen.map((s) => `  * ${s}`).join("\n") || "  (belum ada)"}

Balas HANYA JSON valid (tanpa teks lain):
{"ideas":[{"topic":"judul topik singkat","tool":"nama tool atau kosong","pillar":"id pilar","hook":"kalimat hook 6-10 kata yang membuat penasaran","angle":"sudut penjelasan 1 kalimat","why_now":"alasan relevan sekarang","score":1-10,"facts":[{"claim":"...","source_url":"https://..."}],"sources":[{"title":"...","url":"https://..."}]}]}`;
  let out;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const text = await claude({ model: cfg.model, prompt: attempt === 1 ? prompt : prompt + "\n\nPERBAIKAN: percobaan sebelumnya gagal karena JSON tidak lengkap. Cari hanya 4 ide, tiap ide maksimal 4 fakta pendek, dan balas JSON saja.", maxTokens: 16000, search: attempt === 1 ? 8 : 5 });
    try {
      const i = text.search(/\{\s*"ideas"/);
      out = parseJson(i >= 0 ? text.slice(i) : text);
      break;
    } catch (e) {
      console.error(`riset percobaan ${attempt} gagal: ${e.message}\n--- ujung respons ---\n${text.slice(-600)}\n---`);
      if (attempt === 2) throw e;
    }
  }
  const ideas = (out.ideas || []).filter((i) => i.topic && Array.isArray(i.facts) && i.facts.length >= 3 && Array.isArray(i.sources) && i.sources.length >= 1);
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
  const known = new Set(seen.map(norm));
  let added = 0;
  for (const i of ideas) {
    if (known.has(norm(i.topic))) continue;
    backlog.push({ id: `${today().replace(/-/g, "")}-${String(backlog.length + 1).padStart(3, "0")}`, status: "new", researched_at: today(), ...i });
    added++;
  }
  writeJson(BACKLOG, backlog);
  console.log(`riset: ${ideas.length} ide valid, ${added} ditambahkan ke backlog (total new: ${backlog.filter((i) => i.status === "new").length})`);
  return backlog;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ci = process.argv.indexOf("--count");
  await runResearch({ count: ci >= 0 ? +process.argv[ci + 1] : 6 });
}
