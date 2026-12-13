// words (hasil TTS: [{text,start,end}]) + plan -> timeline untuk renderer.
// Setiap token naskah dipetakan ke waktu dengan alignment LCS (tahan terhadap perbedaan tokenisasi TTS).
import { allTokens, tokenize } from "./plan.mjs";

const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g, "");

export function alignTokens(tokens, heard) {
  const a = tokens.map((t) => norm(t.text)), b = heard.map((h) => norm(h.text));
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = a[i] && a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const start = Array(n).fill(null), end = Array(n).fill(null);
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] && a[i] === b[j]) { start[i] = heard[j].start; end[i] = heard[j].end; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  // isi yang kosong dengan interpolasi di antara tetangga yang diketahui
  const t0 = heard[0]?.start ?? 0, tN = heard.at(-1)?.end ?? 1;
  for (let k = 0; k < n; ) {
    if (start[k] != null) { k++; continue; }
    let q = k; while (q < n && start[q] == null) q++;
    const from = k > 0 ? end[k - 1] : t0, to = q < n ? start[q] : tN, cnt = q - k;
    const span = Math.max(to - from, 0.08 * cnt);
    for (let z = 0; z < cnt; z++) { start[k + z] = from + (span * z) / cnt; end[k + z] = from + (span * (z + 1)) / cnt; }
    k = q;
  }
  const exact = start.filter((_, k) => a[k] && b.includes(a[k])).length;
  return { start, end, matchRatio: n ? exact / n : 1 };
}

const LEAD = 0.25, TAIL = 1.4;

export function buildTimeline(plan, words, audioDuration) {
  const tokens = allTokens(plan);
  const { start, end, matchRatio } = alignTokens(tokens, words);
  const total = +(Math.max(audioDuration, end.at(-1)) + LEAD + TAIL).toFixed(3);
  const at = (k) => +(start[k] + LEAD).toFixed(3), fin = (k) => +(end[k] + LEAD).toFixed(3);

  const scenes = []; let idx = 0;
  plan.scenes.forEach((s, si) => {
    const n = tokenize(s.narration).length;
    scenes.push({ i: si, tok0: idx, tok1: idx + n - 1, start: si === 0 ? 0 : +(at(idx) - 0.12).toFixed(3) });
    idx += n;
  });
  scenes.forEach((s, k) => {
    s.end = k + 1 < scenes.length ? scenes[k + 1].start : total;
    s.words = tokens.slice(s.tok0, s.tok1 + 1).map((t, q) => ({ w: t.text, t: at(s.tok0 + q) }));
  });

  // caption: potong per 2-3 kata, berhenti di tanda baca
  const chunks = []; let cur = [];
  const flush = () => { if (!cur.length) return; chunks.push({ start: at(cur[0]), end: 0, words: cur.map((k) => ({ t: tokens[k].text, a: tokens[k].accent })), last: cur.at(-1) }); cur = []; };
  tokens.forEach((t, k) => {
    if (cur.length && tokens[cur[0]].scene !== t.scene) flush();
    cur.push(k);
    const punct = /[.,!?;:]$/.test(t.text), nx = tokens[k + 1];
    const tailSoon = !!nx && nx.scene === t.scene && /[.!?]$/.test(nx.text); // satu kata terakhir kalimat jangan jadi caption sendirian
    if ((cur.length >= 3 && !(tailSoon && cur.length < 4)) || (punct && cur.length >= 2) || /[.!?]$/.test(t.text)) flush();
  });
  flush();
  chunks.forEach((c, q) => { c.end = q + 1 < chunks.length ? Math.max(chunks[q + 1].start, fin(c.last)) : fin(c.last) + 0.4; delete c.last; });
  // mulut maskot: terbuka saat kata diucapkan
  const mouth = tokens.map((_, k) => [at(k), fin(k)]);
  return { total, lead: LEAD, matchRatio, scenes, chunks, mouth };
}
