# Abidin-videokonten

Produksi otomatis **video edukasi vertikal 9:16 (±60 detik)** seperti contoh: tab navigasi di atas, kartu bergaya brutalist, caption kata kunci, maskot yang bicara. Satu video per hari, dari riset ide sampai terjadwal di Instagram lewat Buffer.

```
riset AI + web  ->  naskah + cek fakta  ->  suara (Edge TTS)  ->  render  ->  jadwal Buffer
ideas/backlog      videos/<slug>/plan     word timestamps       1080x1920    Instagram Reels
```

## Yang perlu Anda lakukan sekali (2 menit)

Settings > Secrets and variables > Actions:

| Jenis | Nama | Isi |
|---|---|---|
| Secret | `ANTHROPIC_API_KEY` | API key Anthropic (naskah + riset web + cek fakta) |
| Secret | `BUFFER_TOKEN` | Token API Buffer (untuk menjadwalkan posting) |
| Variable (opsional) | `AUTOPOST_DISABLED` | isi `true` untuk MENGHENTIKAN posting otomatis (saklar darurat) |

## Alur aman: uji dulu, baru otomatis

1. Actions > **daily-video** > Run workflow, `publish = false`. Video jadi di **Artifacts** (video.mp4, cover.png, post.json). Tidak ada yang diposting.
2. Tonton video. Jika sudah sesuai, jalankan lagi dengan `publish = true` untuk satu posting uji ke Buffer.
3. Setelah disetujui, cron harian (07:00 WIB) membuat dan menjadwalkan video yang tayang **19:00 WIB** ke Instagram m_abidin177.

Untuk menghentikan sementara, buat variable `AUTOPOST_DISABLED = true`; run terjadwal tetap membuat video tapi tidak memposting.

## Bagaimana ide ditemukan

`scripts/research.mjs` meminta Claude + pencarian web mencari ide yang sedang relevan di 5 pilar (`ideas/pillars.json`): tool gratis/open source, tips AI, konsep teknologi, keamanan digital, skill pemula. Setiap ide wajib membawa **fakta + URL sumber** yang benar-benar dibuka. Backlog disimpan di `ideas/backlog.json`; research.yml mengisinya tiap Senin, dan daily-video meriset sendiri bila backlog habis.

## Pengaman kualitas

- Naskah hanya boleh memakai fakta dari riset (tidak mengarang angka/fitur/perintah).
- Pemeriksa fakta (panggilan AI terpisah) menolak naskah yang melenceng; 3 percobaan, lalu run gagal (ide tidak terbuang).
- Validasi: 135-185 kata, 6-10 scene, tipe visual sah, tanpa kata harga/diskon/"dijamin", ajakan follow hanya di scene terakhir.
- Caption otomatis memuat daftar sumber dan catatan "dibuat dengan bantuan AI". Posting ditandai `isAiGenerated`.
- Kecocokan timestamp suara minimal 80%, durasi maksimal 75 detik.

## Struktur

```
config.json            nama channel, suara, jam tayang, channel Buffer
ideas/                 pillars.json (pilar), backlog.json (ide hasil riset)
scripts/research.mjs   riset ide        scripts/write-plan.mjs  naskah + cek fakta
scripts/voice.py       Edge TTS + word timestamps (fallback Whisper)
scripts/render.mjs     HTML -> frame (Playwright) -> mp4 (ffmpeg)
scripts/publish.mjs    branch renders-<slug> + jadwal Buffer
scripts/daily.mjs      orkestrator       render/page.html  template visual
videos/<slug>/         plan.json + post.json tiap video     data/history.json  riwayat
```

Tipe visual (`visual.type`): `title`, `repo`, `grid`, `flow`, `terminal`, `stat`, `compare`, `steps`, `kinetic`, `cta`. Skema lengkap ada di `scripts/lib/plan.mjs` dan contohnya di `examples/sample-plan.json`.

## Uji lokal (tanpa API key, tanpa biaya)

```bash
npm install && npx playwright install chromium
node scripts/test-pipeline.mjs                      # API tiruan + suara palsu + render penuh
node scripts/test-render.mjs --frames 1,8,15,30      # simpan frame PNG di out/test/frames
```

## Presenter

Secara bawaan presenter adalah maskot "Bit" (mulutnya mengikuti kata). Untuk memakai presenter ilustrasi seperti contoh, taruh PNG **transparan** (potongan badan, tanpa latar) di `assets/presenter/`; file pertama (urut abjad) otomatis dipakai menggantikan maskot.

## Batasan yang perlu diketahui

- Cover Reels tidak bisa diatur lewat Buffer API; `cover.png` ada di Artifacts untuk diunggah manual bila mau.
- Dua target Buffer, masing-masing dengan token sendiri (`config.json > buffer.targets`): Facebook "Edukasi AI" (secret `BUFFER_TOKEN`) dan Instagram `m_abidin177` (secret `BUFFER_TOKEN_IG`). Target tanpa secret dilewati dengan peringatan.
- Video diunggah ke branch `renders-<slug>` (repo harus publik agar Buffer bisa mengambil URL-nya); branch lebih dari 7 hari dihapus otomatis.
