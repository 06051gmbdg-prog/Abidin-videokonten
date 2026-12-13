#!/usr/bin/env node
// Cek koneksi token tanpa mencetak token. Usage: node scripts/check-secrets.mjs buffer|anthropic
import { readJson } from "./lib/claude.mjs";
const which = process.argv[2];
if (which === "buffer") {
  const r = await fetch("https://api.buffer.com", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.BUFFER_TOKEN}` }, body: JSON.stringify({ query: "{ account { organizations { id name channels { id name service isDisconnected } } } }" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) { console.error(`::error::Buffer menolak token (HTTP ${r.status}): ${JSON.stringify(j.errors || j).slice(0, 300)}`); process.exit(1); }
  for (const o of j.data.account.organizations) {
    console.log(`Organisasi: ${o.name} (${o.id})`);
    for (const c of o.channels || []) console.log(`  - ${c.service}: ${c.name}  id=${c.id}${c.isDisconnected ? "  TERPUTUS" : ""}`);
  }
  console.log("Token Buffer VALID.");
} else {
  const cfg = readJson("config.json");
  const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: cfg.model, max_tokens: 5, messages: [{ role: "user", content: "ok" }] }) });
  if (!r.ok) { console.error(`::error::Anthropic menolak key (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}`); process.exit(1); }
  console.log("API key Anthropic VALID.");
}
