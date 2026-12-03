# Daily Golem — Reddit Game of the Day 2026

Port 2D harian dari **Crystal Golem** (IP sendiri, entry Decentraland GAME OVER 2026).
Satu boss baru tiap hari, sama untuk semua pemain di seluruh dunia. Target kategori:
**Best Ported Daily Game ($6.000)**. Deadline: 9 Des 2026 09:00 WIB.

## Cara main

1. Buka post Reddit — game muncul di dalam post (splash → tap to play).
2. Klik golem untuk menyerang (10 dmg). Serangan Berat: 25 dmg, cooldown 5 detik.
3. Combo naik x1 → x4 tiap 5 hit beruntun; reset kalau kena hit.
4. Klik spike kristal di bahu golem (30 HP tiap spike). Kalau 2 spike pecah,
   core emas terbuka dan damage ke badan jadi 2x.
5. Dodge (cooldown 3 detik, kebal 1 detik) untuk menghindari serangan boss.
6. Klik shardling kecil untuk menghancurkannya (+5 HP).
7. Batas waktu 5 menit. Menang = skor masuk leaderboard harian.
8. Riwayat pertarungan tersimpan (30 hari terakhir) — lihat "Riwayat" di
   layar lobby/hasil. Musik "Five Armies" menyala saat fight dimulai;
   tombol Musik di header untuk on/off.

**1 fight per pemain per hari.** Menang = skor terkunci. Kalah = tunggu besok,
boss baru. HP pemain reset ke 100 tiap hari; yang kebawa cuma streak, XP,
dan leaderboard.

## Boss harian (deterministik, dari tanggal UTC)

- Epoch hari 0 = 2026-12-01. `tier = hari mod 3` (mudah → sedang → sulit),
  `set senjata = floor(hari / 3) mod 10` — 10 set senjata = 30 hari tanpa ulang.
- HP: mudah ~1500, sedang ~1800, sulit ~2100 (angka persis + elemen diacak seed tanggal).
  Dinaikkan x6 pada 3 Des 2026 setelah playtest: boss sulit 361 HP mati dalam 21 detik.
- Elemen harian: Api / Es / Petir / Bumi / Kristal.
- Senjata golem: mudah selalu tinju kosong; sedang/sulit pakai senjata set hari itu.
- Gerakan golem dari seed tanggal (sama untuk semua pemain): fase 1 jalan +
  geser kiri-kanan, fase 2 tambah dash menerjang (ada tanda dulu), fase 3
  teleport ke titik acak + lompat slam. Tiap spike pecah, golem lompat mundur.

## Jurus surprise (semua ada tanda dulu + bisa di-dodge — bukan instant kill)

- **Mudah:** tanpa jurus, fight polos.
- **Sedang:** HP 50% → 3 minion; HP 30% → petir 1x (golem pukul tanah).
- **Sulit:** HP 50% → 5 minion; sesudah minion kalah → 7 senjata bayangan
  melayang ke pemain (senjata asli tetap di tangan golem); HP 20% → jurus api 1x.

## XP (kosmetik saja — TIDAK nambah damage/HP)

50 XP main hari itu (menang/kalah) + 50 menang + 15 per spike pecah + 20 kalau
capai combo x4 + 5 per shardling + bonus streak (+25 di 3+ hari, +50 di 7+ hari).
Naik level: dari level L ke L+1 butuh `100 + 50 * (L - 1)` XP.
Buka kosmetik: skin pedang (Emas Lv 2, Api Lv 5, Es Lv 8), tema arena
(Malam Lv 4, Lava Lv 6, Gua Kristal Lv 9), gelar (Spike Breaker Lv 3,
Golem Slayer Lv 7), lencana streak (3/7/30 hari).

## Arsitektur

- `src/shared/daily.ts` — logika murni: seed tanggal, generator boss, rotasi
  tier/set senjata, XP + level + kosmetik, skor. Unit test di `daily.test.ts`.
- `src/shared/fight.ts` — matematika combat: damage, combo, fase, jurus
  surprise. Unit test di `fight.test.ts`.
- `src/shared/api.ts` — kontrak API client ↔ server.
- `src/server/routes/api.ts` — `GET /api/init`, `POST /api/result` (Hono +
  Devvit Redis: streak, XP, leaderboard harian, guard 1 fight/hari).
- `src/client/game.tsx` — arena 2D React + state machine fight.
- `src/client/components/GolemSvg.tsx` — golem SVG (core/spike/senjata/element
  berubah dinamis). `src/client/splash.tsx` — splash inline view.
- `src/client/hooks/useGame.ts` — fetch init + submit hasil.

Target tuning (belum terukur): win rate pemain rata-rata ~60–70%.
Ukur dari data menang/kalah di Redis pas playtest 4 Des.

## Perintah

```bash
npm install
npm run test:types   # tsc --build
npm run test:unit    # node --test src/**/*.test.ts
npm run build        # vite build
npm run dev          # devvit playtest (butuh login Reddit di PC sendiri)
npm run deploy       # typecheck + lint + devvit upload (JANGAN publish!)
```

**Jangan publish app** — aturan hackathon melarang publish; cukup upload +
playtest. App tetap private dan tetap lolos syarat.

## Kredit

- Game asli: Crystal Golem — Break the Core (Decentraland GAME OVER 2026).
- Musik: "Five Armies" oleh Kevin MacLeod (CC-BY 4.0) — file `public/music.mp3`
  (loop 60 detik, sama seperti versi Decentraland); mulai saat fight dimulai
  (klik pemain = gesture, jadi lolos aturan autoplay browser); kredit di footer game.
