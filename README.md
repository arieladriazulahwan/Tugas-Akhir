# PindaiMasa — Sistem Pengelolaan Dokumen Resmi & Event Reminder Masa Berlaku

Aplikasi mobile multi-user (**KTP-el, SIM, dan STNK**) berbasis **Optical Character Recognition (Tesseract.js)**, klasifikasi fitur teks OCR, **Hybrid Information Extraction (Regex + Levenshtein Distance $\ge 0.75$)**, dan **Event Reminder siklus penuh**.

## Struktur Direktori

- [`Backend/`](Backend/) — Layanan REST API (Node.js, Express, TypeScript, MySQL, Sharp, Tesseract.js, JWT)
- [`Mobile/`](Mobile/) — Aplikasi Mobile Android/Web (React Native, Expo Router, TypeScript, SecureStore, ImagePicker, Notifications)
- [`Perancangan/`](Perancangan/) — Dokumentasi perancangan sistem, skema SQL, diagram Mermaid, API spec, dan prototipe web ([`Perancangan/tampilan/index.html`](Perancangan/tampilan/index.html))
- [`OCR/`](OCR/) — Direktori model `*.traineddata` baseline (`ind`, `eng`), dataset, dan skrip pelatihan OCR *(pelatihan model ditunda terpisah)*

---

## Panduan Menjalankan Sistem

### 1. Persiapan Database & Backend (`Backend/`)
1. Pastikan MySQL 8.0+ aktif dan buat database `dokumen_masa_berlaku` dengan mengimpor [`Backend/database/schema.sql`](Backend/database/schema.sql) (atau [`Perancangan/databases/schema.sql`](Perancangan/databases/schema.sql)).
2. Sesuaikan konfigurasi pada [`Backend/.env`](Backend/.env).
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
npm run test:extraction   # Uji Levenshtein, HIE 3 dokumen, dan Event Reminder
npm run test:ocr          # Uji pipeline Sharp + Tesseract OCR + Klasifikasi + HIE
npm run test:evaluate     # Benchmark Confusion Matrix & Exact-Match (Baseline vs Hybrid)
npm run test:auth         # Uji isolasi kepemilikan data User A vs User B (butuh MySQL)
npm run test:api          # Uji end-to-end seluruh endpoint HTTP & OCR unlink (butuh MySQL & Backend aktif)
```

### 3. Menjalankan Aplikasi Mobile (`Mobile/`)
```bash
cd Mobile
npm install
npx expo start
```
- Untuk menjalankan di **Emulator Android**, gunakan default URL API `http://10.0.2.2:4000/api`.
- Untuk menjalankan di **HP Android Fisik**, tekan *Ubah URL* pada halaman Login/Profil ke IP LAN komputer Anda (misal `http://192.168.1.10:4000/api`).
- Tersedia juga tombol **Masuk Mode Demo Lokal (Offline)** apabila ingin menguji aplikasi tanpa server MySQL.

### 4. Prototipe Web Interaktif (`Perancangan/tampilan/`)
Buka [`Perancangan/tampilan/index.html`](Perancangan/tampilan/index.html) melalui browser / *Live Server*. Prototipe mendukung Mode Mock Offline maupun koneksi langsung ke Backend menggunakan tombol **Masuk** (JWT Auth) pada header atas.
