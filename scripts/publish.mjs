// Publikasi: (1) taruh mp4 di branch renders-<slug> supaya punya URL publik, (2) jadwalkan ke Buffer (Instagram Reels).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const API = "https://api.buffer.com";

async function gql(query, variables, tokenEnv = "BUFFER_TOKEN") {
  const token = process.env[tokenEnv];
  if (!token) throw new Error(`${tokenEnv} belum diisi (Settings > Secrets and variables > Actions)`);
  const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) throw new Error(`Buffer API ${r.status}: ${JSON.stringify(j.errors || j).slice(0, 600)}`);
  return j.data;
}

export async function checkBuffer() {
  const d = await gql("{ account { organizations { id name } } }");
  return d.account.organizations;
}

export function pushRender(cfg, slug, mp4, coverPng) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("GH_TOKEN tidak ada: pushRender hanya jalan di GitHub Actions");
  const repo = process.env.GITHUB_REPOSITORY || cfg.repo;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "render-"));
  fs.copyFileSync(mp4, path.join(tmp, "video.mp4"));
  if (coverPng && fs.existsSync(coverPng)) fs.copyFileSync(coverPng, path.join(tmp, "cover.png"));
  const git = (...a) => execFileSync("git", a, { cwd: tmp, stdio: "inherit" });
  git("init", "-q", "-b", `renders-${slug}`);
  git("config", "user.name", "github-actions[bot]"); git("config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com");
  git("add", "-A"); git("commit", "-qm", `Render ${slug}`);
  git("push", "-qf", `https://x-access-token:${token}@github.com/${repo}.git`, `renders-${slug}`);
  return `https://raw.githubusercontent.com/${repo}/renders-${slug}/video.mp4`;
}

export async function waitUrl(url, tries = 12) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { method: "HEAD" });
    if (r.ok) return true;
    await new Promise((s) => setTimeout(s, 5000));
  }
  throw new Error(`URL video belum bisa diakses: ${url}`);
}

const dueAt = (hhmm) => {
  const wib = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  const at = new Date(`${wib}T${hhmm}:00+07:00`);
  return (at.getTime() < Date.now() + 10 * 60e3 ? new Date(Date.now() + 15 * 60e3) : at).toISOString();
};

const M = `mutation($input: CreatePostInput!){ createPost(input:$input){ ... on PostActionSuccess { post { id status dueAt channelId } } ... on MutationError { message } } }`;

// Menjadwalkan ke semua target (tiap target boleh memakai token Buffer/akun berbeda). Tidak melempar error per target:
// mengembalikan {done, failed} supaya target yang berhasil tetap tercatat.
export async function scheduleBuffer(cfg, post, videoUrl, { dry = false } = {}) {
  const done = [], failed = [];
  for (const t of cfg.buffer.targets) {
    const metadata = t.service === "instagram" ? { instagram: { type: "reel", shouldShareToFeed: true, isAiGenerated: true } }
      : t.service === "youtube" ? { youtube: { title: post.title, categoryId: "27", madeForKids: false, isAiGenerated: true } }
      : t.service === "facebook" ? { facebook: { type: "reel" } } : {};
    const input = { channelId: t.channelId, text: post.caption, schedulingType: "automatic", mode: "customScheduled", dueAt: dueAt(cfg.buffer.postTimeWIB), assets: [{ video: { url: videoUrl } }], metadata };
    if (dry) { console.log(`[dry] ${t.name}`, JSON.stringify(input).slice(0, 300)); continue; }
    try {
      if (!process.env[t.tokenEnv]) throw new Error(`secret ${t.tokenEnv} belum diisi`);
      const r = (await gql(M, { input }, t.tokenEnv)).createPost;
      if (!r.post) throw new Error(r.message || "createPost gagal");
      console.log(`${t.name} terjadwal ${r.post.dueAt} (${r.post.id})`);
      done.push({ target: t.name, id: r.post.id, dueAt: r.post.dueAt });
    } catch (e) { console.error(`::error::${t.name}: ${e.message}`); failed.push({ target: t.name, error: e.message }); }
  }
  return { done, failed };
}
