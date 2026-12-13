// Pembungkus Anthropic Messages API (fetch murni, tanpa dependensi). Mendukung alat web_search bawaan server.
import fs from "node:fs";

export const readJson = (p, d) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : d);
export const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + "\n");

export async function claude({ model, prompt, system, maxTokens = 4000, search = 0 }) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY belum diisi (Settings > Secrets and variables > Actions)");
  const body = { model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] };
  if (system) body.system = system;
  if (search) body.tools = [{ type: "web_search_20250305", name: "web_search", max_uses: search }];
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await fetch((process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      if (j.stop_reason === "max_tokens") console.warn("::warning::respons terpotong (max_tokens)");
      // dengan web_search, teks sebelum blok pencarian terakhir hanyalah komentar; jawaban akhir ada setelahnya
      let last = -1; j.content.forEach((c, i) => { if (c.type !== "text") last = i; });
      const tail = j.content.slice(last + 1).filter((c) => c.type === "text").map((c) => c.text).join("\n");
      return tail.trim() ? tail : j.content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
    }
    if ((r.status === 429 || r.status >= 500) && attempt < 3) { await new Promise((s) => setTimeout(s, 4000 * attempt)); continue; }
    throw new Error(`Anthropic API ${r.status}: ${JSON.stringify(j).slice(0, 500)}`);
  }
}

// Ambil objek JSON pertama yang seimbang dari teks bebas.
export function parseJson(text) {
  const s = text.replace(/```(?:json)?/g, "");
  const i = s.indexOf("{"); if (i < 0) throw new Error(`respons bukan JSON: ${JSON.stringify(text.slice(0, 200))}`);
  let depth = 0, inStr = false, esc = false;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === "{") depth++; else if (c === "}" && --depth === 0) {
      try { return JSON.parse(s.slice(i, k + 1)); } catch (e) { throw new Error(`JSON rusak: ${e.message}`); }
    }
  }
  throw new Error("JSON tidak lengkap (kemungkinan terpotong, naikkan max_tokens)");
}

export const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
