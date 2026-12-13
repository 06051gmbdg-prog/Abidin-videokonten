#!/usr/bin/env python3
"""align-words.py <audio> <script.txt> <out.words.json>
Word-level timestamps for a voice-over that has none (e.g. kie.ai TTS): faster-whisper transcribes the audio
with word timings, then the transcript is aligned to the SCRIPT words (difflib), so words.json carries the
script's own tokens (cue words like "pasal" / "empat" keep matching) with Whisper's timings. Script words Whisper
heard differently (numbers, names) get times interpolated inside the matched neighbours.
Output format = tts.mjs words.json: [{id,text,start,end}]. Needs: pip install faster-whisper."""
import sys, re, json, difflib, subprocess
import numpy as np
from faster_whisper import WhisperModel

audio, script_path, out = sys.argv[1:4]
script = open(script_path, encoding="utf8").read().split()
norm = lambda s: re.sub(r"[^a-z0-9]", "", s.lower())

model = WhisperModel("medium", device="cpu", compute_type="int8")
# decode with ffmpeg ourselves (bypasses PyAV version trouble inside faster-whisper)
pcm = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", audio, "-f", "f32le", "-ac", "1", "-ar", "16000", "-"], check=True, capture_output=True).stdout, dtype=np.float32)
segs, _ = model.transcribe(pcm, language="id", word_timestamps=True, beam_size=5, vad_filter=True, vad_parameters=dict(min_silence_duration_ms=300, speech_pad_ms=200), condition_on_previous_text=False)
heard = [(w.word.strip(), w.start, w.end) for s in segs for w in s.words if norm(w.word)]
if not heard: raise SystemExit("whisper heard no words")
print("HEARD:", " ".join(f"{h[0]}@{h[1]:.2f}" for h in heard)[:3000])

sn = [norm(w) for w in script]; hn = [norm(h[0]) for h in heard]
start = [None] * len(script); end = [None] * len(script)
sm = difflib.SequenceMatcher(None, sn, hn, autojunk=False)
for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == "equal":
        for k in range(i2 - i1): start[i1 + k], end[i1 + k] = heard[j1 + k][1], heard[j1 + k][2]
    elif tag in ("replace",) and j2 > j1:           # spread the script words over the span Whisper heard
        t0, t1 = heard[j1][1], heard[j2 - 1][2]
        lens = [max(1, len(sn[i])) for i in range(i1, i2)]; tot = sum(lens); c = t0
        for i, L in zip(range(i1, i2), lens):
            start[i], end[i] = c, c + (t1 - t0) * L / tot; c = end[i]
# interpolate anything still empty between known neighbours
dur_total = heard[-1][2]
i = 0
while i < len(script):
    if start[i] is not None: i += 1; continue
    j = i
    while j < len(script) and start[j] is None: j += 1
    t0 = end[i - 1] if i > 0 else heard[0][1]
    t1 = start[j] if j < len(script) else dur_total
    t1 = max(t1, t0 + 0.05 * (j - i))
    n = j - i
    for k in range(n): start[i + k], end[i + k] = t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n
    i = j
words = [{"id": f"w{k}", "text": script[k], "start": round(start[k], 3), "end": round(max(end[k], start[k] + 0.02), 3)} for k in range(len(script))]
json.dump(words, open(out, "w"), indent=1, ensure_ascii=False)
exact = sum(1 for tag, i1, i2, j1, j2 in sm.get_opcodes() if tag == "equal" for _ in range(i2 - i1))
print(f"align: {len(script)} script words, {exact} exact matches ({100 * exact // len(script)}%), speech {words[0]['start']}–{words[-1]['end']}s")
