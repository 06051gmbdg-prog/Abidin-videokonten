#!/usr/bin/env python3
"""voice.py <teks.txt> <out.mp3> <out.words.json> [--voice id-ID-ArdiNeural] [--rate +6%]
Suara Microsoft Edge TTS (gratis). Timestamp kata diambil dari event WordBoundary milik edge-tts.
Jika layanan hanya mengirim batas kalimat (tanpa kata), jatuh ke alignment Whisper (align-words.py)."""
import asyncio, json, os, subprocess, sys

import edge_tts

txt, out_mp3, out_words = sys.argv[1:4]
voice = "id-ID-ArdiNeural"; rate = "+6%"
a = sys.argv[4:]
for i, x in enumerate(a):
    if x == "--voice": voice = a[i + 1]
    if x == "--rate": rate = a[i + 1]
text = open(txt, encoding="utf8").read().strip()

async def main():
    com = edge_tts.Communicate(text, voice, rate=rate, boundary="WordBoundary")
    words, sents = [], []
    with open(out_mp3, "wb") as f:
        async for ch in com.stream():
            if ch["type"] == "audio": f.write(ch["data"])
            elif ch["type"] == "WordBoundary":
                s = ch["offset"] / 1e7; words.append({"text": ch["text"], "start": round(s, 3), "end": round(s + ch["duration"] / 1e7, 3)})
            elif ch["type"] == "SentenceBoundary":
                s = ch["offset"] / 1e7; sents.append({"text": ch["text"], "start": round(s, 3), "end": round(s + ch["duration"] / 1e7, 3)})
    return words, sents

words, sents = asyncio.run(main())
if len(words) >= max(5, len(text.split()) // 2):
    json.dump(words, open(out_words, "w"), ensure_ascii=False, indent=1)
    print(f"voice: {len(words)} kata dari WordBoundary")
else:
    print(f"voice: WordBoundary tidak memadai ({len(words)} kata, {len(sents)} kalimat) -> Whisper alignment", file=sys.stderr)
    here = os.path.dirname(os.path.abspath(__file__))
    subprocess.run([sys.executable, os.path.join(here, "align-words.py"), out_mp3, txt, out_words], check=True)
