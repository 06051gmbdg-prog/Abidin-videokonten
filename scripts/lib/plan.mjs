// Skema plan + validasi + tokenisasi narasi. Dipakai oleh penulis naskah, suara, dan renderer.
export const VISUALS = ["title", "repo", "grid", "flow", "terminal", "stat", "compare", "steps", "kinetic", "cta"];
export const THEMES = ["cream", "navy", "purple"];

// Narasi memakai *kata* untuk menandai kata aksen (huruf serif miring berwarna). Tanda * tidak dibacakan.
export function tokenize(narration) {
  return narration.split(/\s+/).filter(Boolean).map((raw) => {
    const accent = /^\*.*\*[^\w]*$/.test(raw) || (raw.startsWith("*") && raw.length > 1);
    const text = raw.replace(/\*/g, "");
    return { text, accent };
  });
}
export const spokenText = (plan) => plan.scenes.map((s) => tokenize(s.narration).map((t) => t.text).join(" ")).join(" ");
export const allTokens = (plan) => plan.scenes.flatMap((s, si) => tokenize(s.narration).map((t) => ({ ...t, scene: si })));

const FORBIDDEN = /\b(harga|diskon|promo|rp\s?\d|dijamin|pasti (kaya|untung|sukses)|tanpa risiko|100% aman)\b/i;

export function validatePlan(plan, cfg) {
  const errs = [];
  const need = (c, m) => { if (!c) errs.push(m); };
  need(plan && typeof plan === "object", "plan bukan objek");
  if (errs.length) return errs;
  for (const k of ["slug", "title", "topic", "caption"]) need(typeof plan[k] === "string" && plan[k].trim(), `field ${k} kosong`);
  need(Array.isArray(plan.hashtags) && plan.hashtags.length >= 3, "hashtags minimal 3");
  need(Array.isArray(plan.sections) && plan.sections.length >= 3 && plan.sections.length <= 5, "sections 3-5 item");
  need(Array.isArray(plan.sources) && plan.sources.length >= 1 && plan.sources.every((s) => /^https?:\/\//.test(s.url || "")), "sources minimal 1 URL");
  need(Array.isArray(plan.scenes) && plan.scenes.length >= 6 && plan.scenes.length <= 10, "scenes 6-10 item");
  if (errs.length) return errs;
  plan.scenes.forEach((s, i) => {
    const id = `scene ${i + 1}`;
    need(typeof s.narration === "string" && s.narration.trim().split(/\s+/).length >= 6, `${id}: narasi terlalu pendek`);
    need(plan.sections.includes(s.section), `${id}: section "${s.section}" tidak ada di sections`);
    need(THEMES.includes(s.theme), `${id}: theme harus ${THEMES.join("|")}`);
    need(s.visual && VISUALS.includes(s.visual.type), `${id}: visual.type harus salah satu ${VISUALS.join(", ")}`);
    const v = s.visual || {};
    const arr = (x, min, max) => Array.isArray(x) && x.length >= min && x.length <= max;
    switch (v.type) {
      case "title": need(v.big, `${id}: title.big kosong`); break;
      case "repo": need(v.url && v.desc, `${id}: repo butuh url dan desc`); break;
      case "grid": need(arr(v.items, 2, 6) && v.items.every((x) => x.name), `${id}: grid butuh 2-6 items {name}`); break;
      case "flow": need(v.from && arr(v.to, 2, 5), `${id}: flow butuh from dan to[2-5]`); break;
      case "terminal": need(arr(v.lines, 1, 6) && v.lines.every((x) => x.text), `${id}: terminal butuh 1-6 lines {text}`); break;
      case "stat": need(v.value && v.label, `${id}: stat butuh value dan label`); break;
      case "compare": need(v.left && v.right && arr(v.left.items, 1, 4) && arr(v.right.items, 1, 4), `${id}: compare butuh left/right dengan items`); break;
      case "steps": need(arr(v.items, 2, 5), `${id}: steps butuh 2-5 items`); break;
      case "kinetic": need(v.word && String(v.word).length <= 12, `${id}: kinetic.word maks 12 huruf`); break;
      case "cta": break;
    }
  });
  const last = plan.scenes.at(-1);
  need(last && last.visual.type === "cta", "scene terakhir harus bertipe cta");
  const text = spokenText(plan);
  const n = text.split(/\s+/).length;
  const [lo, hi] = cfg.video.targetWords;
  need(n >= lo && n <= hi, `narasi ${n} kata (harus ${lo}-${hi} agar durasi 50-70 detik)`);
  need(!FORBIDDEN.test(text + " " + plan.caption), "narasi/caption memuat kata terlarang (harga/diskon/dijamin/...)");
  const early = plan.scenes.slice(0, -1).map((s) => s.narration).join(" ");
  need(!/\b(follow|ikuti|subscribe)\b/i.test(early), "ajakan follow hanya boleh di scene terakhir");
  plan.slug = String(plan.slug).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return errs;
}
