#!/usr/bin/env node
// Cek koneksi token tanpa mencetak token. Usage: node scripts/check-secrets.mjs buffer|anthropic
import { readJson } from "./lib/claude.mjs";
const which = process.argv[2];
const ENV = process.argv[3] || "BUFFER_TOKEN";
if (which === "buffer") {
  const call = async (query) => {
    const r = await fetch("https://api.buffer.com", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env[ENV]}` }, body: JSON.stringify({ query }) });
    const j = await r.json().catch(() => ({}));
    return { status: r.status, ok: r.ok && !j.errors, j };
  };
  const base = await call("{ account { organizations { id name } } }");
  console.log(`Langkah 1 (token): HTTP ${base.status}`);
  if (!base.ok) { console.error(`::error::Buffer menolak: ${JSON.stringify(base.j.errors || base.j).slice(0, 400)}`); process.exit(1); }
  const orgs = base.j.data.account.organizations;
  console.log("Token Buffer VALID. Organisasi: " + orgs.map((o) => `${o.name} (${o.id})`).join(", "));
  // daftar channel: best-effort, skema bisa berbeda; kegagalan di sini BUKAN masalah token
  for (const o of orgs) {
    for (const q of [`{ channels(input:{organizationId:"${o.id}"}) { id name service } }`, `{ account { organizations { channels { id name service } } } }`]) {
      const r = await call(q);
      if (r.ok) { console.log("Channel:\n" + JSON.stringify(r.j.data, null, 1)); break; }
      console.log(`(query channel dicoba, ditolak: ${JSON.stringify(r.j.errors || r.j).slice(0, 160)})`);
    }
  }
} else {
  const cfg = readJson("config.json");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: cfg.model, max_tokens: 5, messages: [{ role: "user", content: "ok" }] }) });
  if (!r.ok) { console.error(`::error::Anthropic menolak key (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}`); process.exit(1); }
  console.log("API key Anthropic VALID.");
}
