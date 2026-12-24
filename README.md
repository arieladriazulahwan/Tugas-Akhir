# PindaiMasa — Sistem Pengelolaan Masa Berlaku SIM, STNK, dan PBB

Aplikasi mobile multi-user untuk pengelolaan masa berlaku **SIM, STNK, dan SPPT PBB-P2** menggunakan **Optical Character Recognition (Tesseract.js)**, klasifikasi dokumen & 4 peran tanggal berbasis konteks teks, **Dual-Metric Hybrid Information Extraction** (*Levenshtein Distance* + *Normalized Partial Substring Alignment* $\ge 0{,}75$), dan **Event Reminder jarak aktif $\le 1$ tahun**. Apabila pengguna memindai dokumen kependudukan berlaku seumur hidup (**KTP-el**), sistem langsung menghapus citra sementara dan menampilkan pesan penolakan ramah di luar cakupan pengingat.

## Struktur Direktori

- [`Backend/`](Backend/) — Layanan REST API (Node.js, Express, TypeScript, MySQL, Sharp, Tesseract.js, JWT, PII Masking)
- [`Mobile/`](Mobile/) — Aplikasi Mobile Android/Web (React Native, Expo Router, TypeScript, SecureStore, ImagePicker, Notifications)
- [`Perancangan/`](Perancangan/) — Dokumentasi perancangan sistem, skema SQL, diagram Mermaid, API spec, dan prototipe web ([`Perancangan/tampilan/index.html`](Perancangan/tampilan/index.html))
- [`OCR/`](OCR/) — Direktori model `*.traineddata` baseline (`ind`, `eng`), korpus spesimen sintetis (`150` dokumen sumber / `600` citra *Baik, Buram, Gelap, Miring* dengan watermark `SPESIMEN RISET`), dan skrip augmentasi/Colab *(pelatihan model OCR ditunda terpisah)*

---

## Panduan Menjalankan Sistem

### 1. Persiapan Database & Backend (`Backend/`)
1. Pastikan MySQL 8.0+ aktif dan buat database `dokumen_masa_berlaku` dengan mengimpor [`Backend/database/schema.sql`](Backend/database/schema.sql) (atau [`Perancangan/databases/schema.sql`](Perancangan/databases/schema.sql)).
2. Sesuaikan konfigurasi pada [`Backend/.env.example`](Backend/.env.example) $\rightarrow$ `Backend/.env`.
3. Jalankan instalasi & migrasi akun uji (`budi@example.com` & `siti@example.com`, password `Password123!`):
   ```bash
   cd Backend
   npm install
   npm run migrate
   npm run dev
   ```
   Backend aktif di `http://localhost:4000/api`.

### 2. Pengujian & Evaluasi Backend
```bash
cd Backend
npm run build
npm run test:extraction   # Uji Dual-Metric HIE (SIM/STNK/PBB), penolakan KTP-el, PII masking & Reminder <= 1 thn
npm run test:ocr          # Uji Sharp (2400px + border padding 30px) + Tesseract multi-PSM + HIE
npm run test:evaluate     # Benchmark 4 peran tanggal, studi ablasi 3 skema (Baseline vs Norm vs Hybrid) & Uji McNemar
npm run test:auth         # Uji isolasi kepemilikan data User A vs User B (butuh MySQL)
npm run test:api          # Uji end-to-end REST API, penolakan KTP-el out_of_scope, audit trail & OCR unlink (butuh MySQL & server aktif)
```

### 3. Menjalankan Aplikasi Mobile (`Mobile/`)
```bash
cd Mobile
npm install
npx expo start
```
- Untuk menjalankan di **Emulator Android**, gunakan default URL API `http://10.0.2.2:4000/api`.
- Untuk menjalankan di **HP Android Fisik**, tekan *Ubah URL* pada halaman Login/Profil ke IP LAN komputer Anda (misal `http://192.168.1.10:4000/api`).
- Tersedia tombol **Masuk Mode Demo Lokal (Offline)** apabila ingin menguji aplikasi tanpa server MySQL (termasuk sampel SIM, STNK, SPPT PBB, dan uji penolakan KTP-el).

### 4. Prototipe Web Interaktif (`Perancangan/tampilan/`)
Buka [`Perancangan/tampilan/index.html`](Perancangan/tampilan/index.html) melalui browser / *Live Server* untuk mensimulasikan pengelolaan **SIM, STNK, SPPT PBB**, pengujian mode **Hybrid vs Baseline**, dan uji penolakan KTP-el secara interaktif.
