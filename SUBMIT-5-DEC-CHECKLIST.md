# Daily Golem — Submit 5 Des 2026 (checklist)

Keputusan user 4 Des ~19:13 WIB: submit dimajukan dari 8 Des ke **besok, 5 Des**.
Deadline keras tetap 9 Des 09:00 WIB. Pengingat submit 8 Des tetap jalan sebagai cadangan.

## Boss besok (5 Des, tanggal UTC — baru main sesudah 07:00 WIB)

Dihitung dari `src/shared/daily.ts` (`getBossForDate`), dan perhitungannya
**terverifikasi**: rumus yang sama menghasilkan boss 4 Des persis seperti
playtest (Es, HP 1487 — user kalah di 102/1487 HP).

- Tier: **Sedang** (day 4, 4 mod 3 = 1), set senjata 2
- Elemen: **Es**
- HP: **1773**, damage boss: **11** per slam kalau gagal dodge
- Senjata golem: **Kapak Batu** (medium pakai senjata; mudah tinju kosong)
- Jurus sedang: HP 50% → 3 minion; HP 30% → petir 1x (pukul tanah)
- Catatan jam: main 00:00–06:59 WIB = masih boss 4 Des (Mudah/Es).
  Boss 5 Des baru muncul sesudah 07:00 WIB.

## Urutan besok (5 Des)

### 1. Pagi 08:00 — test di HP (pengingat sudah diset)
- **Android:** buka link playtest dari aplikasi Reddit Android, main 1 fight.
- **Web:** buka link playtest yang sama dari Chrome di HP, main 1 fight.
- Cek tiap versi: tap ke golem/spike kena damage, tombol Serangan Berat +
  Dodge bisa dipencet, layout ngepas full lebar HP, golem kelihatan jelas.
- Ini test HP pertama — selama ini baru di PC.
- Link playtest: https://www.reddit.com/r/daily-golem_dev/?playtest=daily-golem

### 2. Retest fix golem hilang (kalau belum dilakukan malam ini)
- Download ZIP baru (commit `091f0dcf`), `npm.cmd run dev`, main 1 fight.
- 6 cek: ukuran golem konsisten, spike kiri/kanan kena, core kebuka setelah
  kedua spike pecah, sprite tidak fallback ke SVG, animasi serang + angka
  damage jalan, tidak ada clipping/layout shift.
- Fix-nya: waypoint dijepit x 14–86% y 30–62%, banner telegraph dipindah
  ke slot di atas arena. Jangan upload sebelum retest bersih.

### 3. Matikan Mode Tes — SEBELUM upload
- `src/server/routes/api.ts` baris 62: `ALLOW_REPLAY_FOR_TESTING` saat ini
  masih **`true`** (dicek 4 Des 19:57 WIB). Ubah jadi `false`.
- Kalau lupa, semua orang bisa main berulang kali dan kunci 1 fight/hari rusak.

### 4. Upload — `npm run deploy`, JANGAN `npm run launch`
- Upload saja (app tetap privat, tetap lolos). Publish dilarang aturan hackathon.
- Sesudah deploy: update ke versi terbaru di developers.reddit.com/apps/daily-golem,
  lalu buat demo post di r/daily-golem_dev (post publik yang menjalankan game).
- Pengingat upload: 5 Des 09:00 WIB.

### 5. Video + README + Devpost — sore hari (pengingat 14:00 WIB)
- **Video demo < 1 menit:** rekam 1 fight bersih (pecahin 2 spike, core kebuka),
  upload ke YouTube (Unlisted boleh, channel FREECOIN — sama seperti video SLAY).
- **README:** sudah ada di repo (89 baris) — tinggal dicek, bukan tulis dari nol.
- **Devpost:** tempel link video YouTube + link app listing + link demo post
  r/daily-golem_dev. Tulis jelas ini **port dari IP sendiri (Crystal Golem,
  Decentraland GAME OVER 2026)** — syarat kategori Best Ported Daily Game.
- **Nama game: DIPUTUSKAN 4 Des ~20:42 WIB — tetap "Daily Golem", TIDAK ganti nama.**

## Hadiah (23 pemenang, total $35.000)
- Target: **Best Ported Daily Game — $6.000**
- Cadangan realistis: Honorable Mentions — $1.000 x10
- Bonus: Best Daily Game — $15.000 (berat, lawan semua peserta)
- Gampang: Feedback Awards — $200 x5, caranya isi survei feedback Devvit
  (pengingat 6 Des 10:00 WIB, sesudah submit beres)
- Tidak cocok: Devvit Helper $500 x6 (buat tool developer, bukan game)

## Kalau besok kelewat
- Pengingat submit 8 Des 10:00 WIB tetap jalan (user minta dipertahankan).
- Deadline keras 9 Des 09:00 WIB.
