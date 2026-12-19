# PindaiMasa — Rancang Bangun Aplikasi Mobile Pengelolaan Dokumen dan Masa Berlaku Menggunakan Optical Character Recognition dan Hybrid Information Extraction Berbasis Event Reminder

> **Dokumen Induk Perancangan Tugas Akhir (Master Design Document)**  
> Pusat dokumentasi perancangan sistem, spesifikasi teknis, metodologi penelitian, serta roadmap implementasi 8 tahap.

---

## Daftar Isi

1. [Identitas Proyek dan Status Pengembangan](#1-identitas-proyek-dan-status-pengembangan)
2. [Ringkasan Proyek](#2-ringkasan-proyek)
3. [Latar Belakang dan Permasalahan](#3-latar-belakang-dan-permasalahan)
4. [Rumusan Masalah, Tujuan, dan Manfaat](#4-rumusan-masalah-tujuan-dan-manfaat)
5. [Ruang Lingkup dan Batasan Sistem](#5-ruang-lingkup-dan-batasan-sistem)
6. [Target Pengguna dan Skenario Penggunaan](#6-target-pengguna-dan-skenario-penggunaan)
7. [Kebutuhan Sistem (Functional & Non-Functional Requirements)](#7-kebutuhan-sistem)
8. [Rancangan Fitur Utama](#8-rancangan-fitur-utama)
9. [Alur dan Arsitektur Sistem](#9-alur-dan-arsitektur-sistem)
10. [Rancangan Klasifikasi Dokumen, OCR, dan HIE](#10-rancangan-klasifikasi-dokumen-ocr-dan-hie)
11. [Rancangan Mekanisme Event Reminder (3 Jenis Dokumen Resmi)](#11-rancangan-mekanisme-event-reminder)
12. [Rancangan Basis Data dan Struktur Relasi](#12-rancangan-basis-data-dan-struktur-relasi)
13. [Rancangan REST API](#13-rancangan-rest-api)
14. [Rancangan Antarmuka Mobile dan Prototipe Web](#14-rancangan-antarmuka-mobile-dan-prototipe-web)
15. [Keamanan, Privasi, dan Manajemen Risiko](#15-keamanan-privasi-dan-manajemen-risiko)
16. [Rencana Pengujian dan Evaluasi](#16-rencana-pengujian-dan-evaluasi)
17. [Urutan 8 Tahapan Implementasi](#17-urutan-8-tahapan-implementasi)
18. [Panduan Bimbingan Akademik dan Checklist Proposal](#18-panduan-bimbingan-akademik-dan-checklist-proposal)

---

## 1. Identitas Proyek dan Status Pengembangan

| Parameter | Keterangan |
|---|---|
| **Nama Aplikasi** | **PindaiMasa** (*Pindai Dokumen & Pengingat Masa Berlaku*) |
| **Judul Proyek** | Rancang Bangun Aplikasi Mobile Pengelolaan Dokumen dan Masa Berlaku Menggunakan Optical Character Recognition dan Hybrid Information Extraction Berbasis Event Reminder |
| **Bentuk Penelitian** | Rancang bangun perangkat lunak dan evaluasi eksperimental ekstraksi informasi |
| **Platform Target** | Android |
| **Frontend Mobile** | React Native + TypeScript |
| **Prototipe UI** | HTML5, CSS3, JavaScript interaktif (tersedia di folder `tampilan/`) |
| **Backend Service** | Node.js, Express.js, TypeScript |
| **Database** | MySQL (Database: `dokumen_masa_berlaku`) |
| **Autentikasi** | Akun pengguna multi-user, password hash (bcrypt), JWT Token Authorization |
| **Klasifikasi Dokumen** | Pembobotan fitur kata kunci & pola struktural teks hasil OCR (`CONFIDENCE_THRESHOLD = 0.70`) |
| **OCR Engine** | Tesseract.js (Bahasa: `ind+eng`) dengan image preprocessing Sharp |
| **Metode Ekstraksi** | Hybrid Information Extraction (`Regular Expression` + `Levenshtein Distance >= 0.75`) |
| **Cakupan Dokumen** | **3 Dokumen Resmi Indonesia: KTP-el, SIM, dan STNK** |

### Status Pengembangan Aktual

- [x] **Audit Backend & Database**: Verifikasi struktur MySQL, konektivitas pool `db.ts`, dan integritas route Express.
- [x] **Skema Basis Data Multi-User**: Rancangan tabel `users`, relasi `user_id` pada `documents`, dan dukungan 3 jenis dokumen resmi (`KTP`, `SIM`, `STNK`) di `databases/schema.sql`.
- [x] **Data Awal (Seed Data)**: Data uji multi-user (Budi & Siti) untuk memverifikasi isolasi akun di `databases/seed.sql`.
- [x] **REST API Pengelolaan Dokumen**: CRUD lengkap, penghitungan status real-time (memperhitungkan `expiry_date` dan `annual_due_date` STNK), validasi Zod.
- [x] **Audit Trail / Versi Dokumen**: Pencatatan riwayat nomor dan tanggal lama vs baru di `document_versions`.
- [x] **Sinkronisasi Event Reminder**: Engine kalkulasi transaksional lengkap: pra-kedaluwarsa (H-30, H-14, countdown harian H-7 s/d H-1), hari-H (H-0), dan pasca-kedaluwarsa H+ (harian H+1 s/d H+7 serta mingguan hingga 52 minggu), termasuk siklus ganda STNK (`ANNUAL_DUE` PKB 1 tahunan & `EXPIRY` Plat 5 tahunan) dan pengecualian KTP-el (0 pengingat).
- [x] **Pipeline OCR & Prapemrosesan**: Preprocessing citra (rotate, resize, grayscale, sharpen) menggunakan Sharp dan Tesseract.js worker dengan pembersihan worker otomatis.
- [x] **Hybrid Information Extraction (HIE) 3 Dokumen**: Parser terpadu untuk KTP-el, SIM, dan STNK menggunakan kombinasi *Regular Expression* + *Levenshtein Distance* ($\ge 0.75$) beserta mode komparatif `HYBRID` vs `BASELINE` di `information-extraction.service.ts`.
- [x] **Layanan Klasifikasi Dokumen**: Klasifikasi otomatis berbasis pembobotan fitur kata kunci & pola struktural teks OCR di `classification.service.ts` dengan ambang batas keyakinan (`CONFIDENCE_THRESHOLD = 0.70`).
- [x] **Wadah Model & Pelatihan OCR (`/OCR`)**: Direktori terpusat `/OCR` dengan subfolder `models/`, `dataset/` (ktp, sim, stnk), `scripts/`, baseline traineddata, serta auto-discovery di `ocr.service.ts`.
- [x] **Diagram Perancangan Sistem**: Diagram arsitektur, alur sistem, use case, dan ERD lengkap di folder `diagram/`.
- [x] **Autentikasi & Kepemilikan Data Backend**: Pembuatan tabel `users`, penambahan `user_id`, endpoint `/api/auth/*`, dan middleware JWT teruji 100%.
- [x] **Aplikasi Mobile (React Native / Expo)**: Implementasi login/registrasi JWT (`expo-secure-store`), kamera & galeri (`expo-image-picker`), pemindaian OCR + review human-in-the-loop, CRUD dokumen + input manual, riwayat versi (*audit trail*), panduan resmi, dan mode demo offline.
- [x] **Pengiriman Notifikasi Lokal Perangkat**: Integrasi `expo-notifications` dengan Android notification channel dan sinkronisasi status `PATCH /api/reminders/:id/status` serta `POST /api/reminders/mark-due`.
- [ ] **Pelatihan Model OCR & Evaluasi Dataset Foto Riil Bab IV**: Skrip benchmark teks terstruktur (`evaluate-bab4.ts`) telah tersedia dan lulus uji; pelatihan model OCR di folder `/OCR` serta pengujian pada dataset foto fisik ditunda sesuai arahan.

---

## 2. Ringkasan Proyek

Aplikasi **PindaiMasa** dirancang untuk mengatasi permasalahan lupa memperpanjang dokumen resmi warga negara Indonesia yang memiliki karakteristik masa berlaku berbeda-beda, dengan cakupan 3 jenis dokumen utama: **KTP-el, SIM, dan STNK**.

Sistem menerapkan arsitektur **multi-user** di mana setiap pengguna memiliki akun terisolasi. Pengguna dapat menginput data dokumen secara manual atau memotret dokumen fisik melalui kamera/galeri.

Pada alur pemindaian:
1. Citra diproses melalui prapemrosesan (**Sharp**: auto-rotate, resize, grayscale, normalize, sharpen) dan dibaca teks mentahnya oleh **OCR Tesseract.js (`ind+eng`)**.
2. **Modul Klasifikasi Dokumen Otomatis** memprediksi kategori dokumen (**KTP / SIM / STNK**) berdasarkan pembobotan fitur kata kunci dan pola struktural teks OCR ($\text{Confidence Threshold} \ge 0.70$).
3. **Hybrid Information Extraction (HIE)** memetakan teks mentah menjadi atribut terstruktur menggunakan kombinasi *Regular Expression* dan pencocokan kemiripan label berbasis *Levenshtein Distance* ($\text{Similarity} \ge 0.75$).
4. Demi privasi, **gambar sementara langsung dihapus** (*unlink*) setelah ekstraksi selesai.
5. Hasil ekstraksi ditampilkan kepada pengguna dalam formulir review untuk diperiksa dan dikoreksi (*human-in-the-loop confirmation*).
6. Setelah dikonfirmasi, sistem menyimpan metadata dan secara otomatis mengaktifkan **Event Reminder** berjenjang sesuai karakteristik regulasi dokumen terkait.

---

## 3. Latar Belakang dan Permasalahan

1. **Konsekuensi Hukum & Finansial Keterlambatan:**
   - **SIM:** Keterlambatan 1 hari mengakibatkan SIM mati dan pemilik wajib mengulang ujian teori & praktik pembuatan SIM baru (Perpol No. 5 Tahun 2021).
   - **STNK:** Memiliki siklus ganda, yaitu pengesahan Pajak Kendaraan Bermotor (PKB) 1 tahunan yang dikenakan denda jika terlambat, serta perpanjangan STNK & ganti plat TNKB 5 tahunan yang berisiko penghapusan registrasi kendaraan jika diabaikan (UU No. 22 Tahun 2009 Pasal 74).
   - **KTP-el:** Berlaku seumur hidup (UU No. 24 Tahun 2013), tetapi tetap perlu disimpan datanya dalam satu repositori bersama SIM dan STNK tanpa memicu pengingat kedaluwarsa palsu.
2. **Kelemahan Pencatatan Manual:** Pengguna kesulitan melacak beberapa dokumen sekaligus dengan siklus kedaluwarsa yang berbeda-beda (seumur hidup, 1 tahunan, dan 5 tahunan).
3. **Keterbatasan OCR Konvensional:** OCR hanya menghasilkan susunan teks mentah dan sering mengalami derau salah baca karakter pada label (misal `"BERLAKU"` terbaca `"8ERLAKU"`), sehingga membutuhkan klasifikasi otomatis dan *Hybrid Information Extraction* (*Regex* + *Levenshtein Distance*).
4. **Keamanan & Privasi Data Pribadi:** Dokumen identitas mengandung informasi sensitif (PII), sehingga data wajib diproteksi per akun dan citra fisik tidak boleh disimpan permanen di server.

---

## 4. Rumusan Masalah, Tujuan, dan Manfaat

### Rumusan Masalah
1. Bagaimana merancang dan membangun aplikasi mobile *multi-user* yang mengintegrasikan teknologi *Optical Character Recognition* (OCR) dan *Hybrid Information Extraction* (HIE) untuk mendigitalisasi dan mengenali 3 jenis dokumen resmi Indonesia (KTP-el, SIM, dan STNK) secara otomatis?
2. Bagaimana mengimplementasikan metode *Hybrid Information Extraction* yang menggabungkan aturan *Regular Expression* dan pencocokan kemiripan kata kunci berbasis *Levenshtein Distance* untuk mengekstrak atribut penting serta menentukan jadwal *Event Reminder* siklus penuh?
3. Seberapa tinggi tingkat akurasi klasifikasi dokumen dan ekstraksi informasi metode *Hybrid Information Extraction* dibandingkan dengan metode *baseline* (*Regular Expression* murni tanpa pencocokan kemiripan label)?

### Tujuan Penelitian
1. Menghasilkan rancang bangun aplikasi mobile *multi-user* (**PindaiMasa**) berbasis Android dan layanan *backend* Node.js/MySQL dengan kontrol akses akun terisolasi.
2. Mengimplementasikan *pipeline* prapemrosesan citra, OCR Tesseract.js, klasifikasi otomatis berbasis pembobotan fitur teks OCR, metode *Hybrid Information Extraction* (*Regex* + *Levenshtein Distance*), dan penjadwalan *Event Reminder* siklus penuh.
3. Mengukur dan menganalisis kinerja klasifikasi dokumen (*Accuracy, Precision, Recall, F1-Score*) serta membandingkan akurasi *Exact-Match* metode *Hybrid Information Extraction* terhadap metode *baseline*.

### Manfaat Penelitian
- **Manfaat Teoritis:** Memberikan bukti empiris ilmiah mengenai peningkatan akurasi ekstraksi informasi melalui penggabungan *Regular Expression* dan *Levenshtein Distance* ($\ge 0.75$) dalam menangani derau karakter OCR pada dokumen resmi Indonesia (KTP-el, SIM, dan STNK).
- **Manfaat Praktis:** Membantu masyarakat mendigitalisasi dokumen penting secara cepat tanpa ketik manual serta mencegah keterlambatan perpanjangan SIM 5 tahunan dan pembayaran pajak tahunan (PKB) maupun ganti plat 5 tahunan STNK.

---

## 5. Ruang Lingkup dan Batasan Sistem

### Ruang Lingkup
- Platform mobile Android dengan antarmuka pengguna responsif (**PindaiMasa**).
- Dukungan 3 jenis dokumen resmi Indonesia: **KTP-el, SIM (Golongan A dan C), dan STNK**.
- Autentikasi multi-user dengan enkripsi password (bcrypt) dan token JWT.
- Klasifikasi jenis dokumen otomatis berbasis pembobotan fitur teks & pola struktural OCR ($\text{Confidence Threshold} \ge 0.70$) dengan opsi pemilihan manual jika keyakinan rendah.
- Penghapusan otomatis file gambar sementara setelah OCR selesai dieksekusi.
- Penjadwalan reminder otomatis siklus penuh dan pencatatan riwayat versi (*audit trail*).

### Batasan Sistem
- Sistem **tidak memverifikasi keaslian dokumen secara forensik** atau legalitas hukum fisik.
- Sistem **tidak terhubung langsung secara API ke Dukcapil, Korlantas Polri, atau Samsat**.
- KTP-el dicatat sebagai dokumen seumur hidup tanpa jadwal reminder kedaluwarsa (`0` pengingat).

---

## 6. Target Pengguna dan Skenario Penggunaan

### Profil Pengguna
Warga negara Indonesia produktif yang memiliki KTP-el, SIM, dan kendaraan bermotor (STNK) yang membutuhkan satu dasbor terpusat untuk memantau masa berlaku dokumen dan kewajiban pajak kendaraannya.

---

## 7. Kebutuhan Sistem

### 7.1 Kebutuhan Fungsional (Functional Requirements)

| Kode | Deskripsi Kebutuhan |
|---|---|
| **FR-01** | Pengguna dapat melakukan registrasi, login, dan logout dengan aman. |
| **FR-02** | Pengguna hanya dapat mengakses dokumen, riwayat, dan pengingat miliknya sendiri (*user isolation*). |
| **FR-03** | Sistem dapat mengklasifikasikan jenis dokumen secara otomatis (KTP-el, SIM, STNK) dari teks hasil OCR. |
| **FR-04** | Sistem menyajikan pilihan kategori manual jika keyakinan klasifikasi berada di bawah ambang batas ($< 70\%$). |
| **FR-05** | Sistem dapat melakukan prapemrosesan citra Sharp dan ekstraksi teks menggunakan Tesseract.js. |
| **FR-06** | Sistem dapat mengekstrak data entitas sesuai jenis dokumen menggunakan metode HIE (*Regex* + *Levenshtein Distance*). |
| **FR-07** | Sistem menyajikan formulir konfirmasi dan koreksi bagi pengguna sebelum data disimpan ke database. |
| **FR-08** | Sistem menghapus file gambar sementara dari server segera setelah proses OCR selesai. |
| **FR-09** | Pengguna dapat mengelola dokumen (lihat, tambah manual, perbarui, hapus) dengan status masa berlaku real-time. |
| **FR-10** | Sistem otomatis menyinkronkan jadwal Event Reminder pada tabel `reminders` dan mencatat riwayat ke `document_versions`. |

---

## 8. Rancangan Fitur Utama

```
PindaiMasa Core Modules
├── Modul Autentikasi & Akun (Register, Login, JWT, User Isolation)
├── Modul Klasifikasi Dokumen Otomatis (Pembobotan Fitur Teks OCR: KTP-el, SIM, STNK)
├── Modul OCR & HIE (Sharp Preprocessing + Tesseract.js + Regex & Levenshtein >= 0.75)
├── Modul Review & Konfirmasi Pengguna (Human-in-the-loop Data Cleansing)
├── Modul Dasbor & Manajemen Dokumen (Katalog 3 Jenis Dokumen Resmi & Status Masa Berlaku)
├── Modul Event Reminder (Penjadwalan Otomatis SIM 5 Thn & STNK Siklus Ganda PKB/Plat)
├── Modul Audit Trail (Riwayat Pembaruan & Perpanjangan Dokumen)
└── Modul Panduan Resmi Pengurusan (Dukcapil KTP-el, Satpas/SINAR SIM, Samsat/SIGNAL STNK)
```

---

## 9. Alur dan Arsitektur Sistem

Seluruh diagram pemodelan visual sistem tersimpan pada format Mermaid di direktori [`diagram/`](diagram/):

1. **Arsitektur Sistem ([`diagram/arsitektur.mmd`](diagram/arsitektur.mmd)):**  
   Menggambarkan Client Layer (React Native), API & Security Layer (JWT Middleware), Backend Services (Auth, Classifier, OCR, HIE, Reminder Engine), dan Database Layer (MySQL).
2. **Alur Sistem ([`diagram/alur-sistem.mmd`](diagram/alur-sistem.mmd)):**  
   Alur login $\rightarrow$ upload citra $\rightarrow$ prapemrosesan & OCR $\rightarrow$ klasifikasi otomatis $\rightarrow$ HIE $\rightarrow$ konfirmasi user $\rightarrow$ transaksi simpan basis data $\rightarrow$ penjadwalan reminder $\rightarrow$ siklus perpanjangan.
3. **Use Case Diagram ([`diagram/use-case.mmd`](diagram/use-case.mmd)):**  
   Memetakan interaksi Aktor Pengguna dan Background Scheduler terhadap 18 Use Case sistem.
4. **Entity Relationship Diagram ([`diagram/erd.mmd`](diagram/erd.mmd)):**  
   Relasi 5 tabel: `users`, `documents`, `extraction_results`, `document_versions`, dan `reminders`.

---

## 10. Rancangan Klasifikasi Dokumen, OCR, dan HIE

Rancangan teknis detail didokumentasikan di [`ocr-hie/ocr-hie-design.md`](ocr-hie/ocr-hie-design.md).

### 10.1 Klasifikasi Dokumen Otomatis Berbasis Pembobotan Fitur Teks OCR
- Menggunakan pembobotan kata kunci spesifik dan pola struktural hasil OCR (*Rule & Feature Weighting* sesuai Persamaan 2.1a & 2.1b) untuk mengelompokkan 3 kelas dokumen: `KTP`, `SIM`, `STNK`.
- Ambang batas keyakinan (*Confidence Threshold*): $\ge 0.70$ (70%). Jika di bawah nilai ini, sistem mengaktifkan flag `needs_manual_selection: true` dan meminta pengguna memilih kategori secara manual di formulir review.

### 10.2 Target Entitas Ekstraksi Terstruktur (HIE)
HIE memadukan ekspresi reguler (*Regular Expression*), pencocokan kemiripan kata kunci berbasis *Levenshtein Distance* ($\text{Similarity} \ge 0.75$, Persamaan 2.2 & 2.3), dan normalisasi kalender ISO:
- **KTP-el:** NIK (16 digit), Nama Lengkap, Tempat & Tanggal Lahir, Jenis Kelamin, Alamat, Agama, Status Perkawinan, Pekerjaan, Kewarganegaraan, Masa Berlaku: Seumur Hidup (`expiry_date: null`).
- **SIM:** Golongan SIM (A, B, C, D), Nomor SIM (14 digit: `\d{4}-\d{4}-\d{6}`), Nama Pemilik, Tempat & Tanggal Lahir, Jenis Kelamin, Alamat, Pekerjaan, Tanggal Kedaluwarsa (5 tahun).
- **STNK:** Nomor Registrasi / Plat Polisi, Nama Pemilik, Alamat, Merk / Tipe Kendaraan, Jenis / Model, Tahun Pembuatan, Isi Silinder, Nomor Rangka / VIN, Nomor Mesin, Warna, Tanggal Pajak Tahunan (PKB), Tanggal Masa Berlaku STNK 5 Tahun.
- **Normalisasi Kalender:** Mendukung format numerik (`DD-MM-YYYY`, `DD/MM/YYYY`) dan format nama bulan dwibahasa Indonesia/Inggris (misal: `15 AUG 1990`, `15 AGS / AUG 2028`).

### 10.3 Direktori Pelatihan dan Model OCR (`/OCR`)
- Seluruh model OCR (`ind.traineddata`, `eng.traineddata`) diletakkan di direktori terpusat `/OCR` (`OCR/models/`, `OCR/dataset/`, `OCR/scripts/`).
- Backend (`ocr.service.ts`) mendeteksi model OCR secara dinamis melalui fungsi `getOcrLangPath()` dan variabel lingkungan `OCR_LANG_PATH=../OCR` pada file `.env`.

---

## 11. Rancangan Mekanisme Event Reminder

Rancangan teknis detail didokumentasikan di [`event-reminder/event-reminder-design.md`](event-reminder/event-reminder-design.md).

Event Reminder dirancang dengan **siklus hidup lengkap (Full Lifecycle)** yang mencakup peringatan awal, hitungan mundur harian minggu terakhir, hari jatuh tempo, hingga peringatan pasca-kedaluwarsa (H+):

### 1. Siklus Lengkap per Dokumen:
1. **SIM (Surat Izin Mengemudi — Siklus 5 Tahunan):**
   - **Peringatan Awal (`BEFORE_EXPIRY`):** H-30 hari dan H-14 hari (persiapan tes kesehatan e-Rikkes & psikologi).
   - **Countdown Kritis Harian (`BEFORE_EXPIRY`):** **H-7, H-6, H-5, H-4, H-3, H-2, H-1 hari** (peringatan intensif setiap hari di 1 minggu terakhir).
   - **Jatuh Tempo (`ON_EXPIRY`):** **Hari-H / H-0** (hari terakhir berlakunya SIM).
   - **Pasca-Kedaluwarsa H+ (`AFTER_EXPIRY`):**
     - **H+1 s/d H+7 hari:** Peringatan harian darurat bahwa SIM telah mati/kedaluwarsa.
     - **H+14, H+21 ... s/d 52 minggu:** Peringatan berkala mingguan penanda dokumen wajib dibuat baru melalui ujian ulang.
2. **STNK (Surat Tanda Nomor Kendaraan — Siklus Ganda 1 Tahunan & 5 Tahunan):**
   - **Pajak Tahunan PKB (`ANNUAL_DUE`):** H-30, H-14, countdown harian H-7 s/d H-1 hari, dan Hari-H / H-0 (sebelum terkena denda PKB & SWDKLLJ).
   - **Ganti Plat 5 Tahun (`EXPIRY`):** Mengikuti pola H-30, H-14, countdown harian H-7 s/d H-1 hari, Hari-H (H-0), serta pengingat keterlambatan H+1 s/d H+7 dan mingguan (`AFTER_EXPIRY`).
3. **KTP-el (KTP Elektronik — Seumur Hidup):**
   - Berlaku **Seumur Hidup** (*Lifetime* berdasarkan UU No. 24 Tahun 2013). Metadata disimpan namun **dilewati dari pembuatan jadwal reminder** (`0` pengingat).

### 2. Formula Kalkulasi Tanggal:
$$\text{Tanggal Pengingat Pra-Kedaluwarsa} = \text{Tanggal Kedaluwarsa} - \text{Interval Hari}$$
$$\text{Tanggal Pengingat Pasca-Kedaluwarsa (H+)} = \text{Tanggal Kedaluwarsa} + \text{Interval Hari}$$

---

## 12. Rancangan Basis Data dan Struktur Relasi

Skema database tersimpan di [`databases/schema.sql`](databases/schema.sql), kamus data di [`databases/data-dictionary.md`](databases/data-dictionary.md), dan seed data di [`databases/seed.sql`](databases/seed.sql).

### 5 Tabel Utama:
1. **`users`**: `id`, `name`, `email` (UNIQUE), `password_hash`, `created_at`, `updated_at`.
2. **`documents`**: `id`, `user_id` (FK `users.id`), `document_type` (`KTP`/`SIM`/`STNK`), `document_number`, `document_name`, `holder_name`, `issue_date`, `expiry_date` (NULL untuk KTP), `annual_due_date` (Pajak Tahunan PKB STNK), `notes`, `status` (`ACTIVE`/`EXPIRING`/`EXPIRED`).
3. **`extraction_results`**: `id`, `document_id` (FK), `raw_text`, `extracted_data` (JSON), `extraction_method`, `confidence_score`, `is_confirmed`, `created_at`.
4. **`document_versions`**: `id`, `document_id` (FK), `previous_document_number`, `previous_expiry_date` (NULL untuk KTP), `new_document_number`, `new_expiry_date` (NULL untuk KTP), `change_notes`, `changed_at`.
5. **`reminders`**: `id`, `document_id` (FK), `reminder_date`, `reminder_type` (`BEFORE_EXPIRY`/`ON_EXPIRY`/`AFTER_EXPIRY`/`ANNUAL_DUE`), `status` (`PENDING`/`SENT`/`CANCELLED`).

---

## 13. Rancangan REST API

Spesifikasi endpoint lengkap didokumentasikan pada [`api/api-specification.md`](api/api-specification.md).

- **Autentikasi:** `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`.
- **Pengelolaan Dokumen:** `GET /api/documents`, `GET /api/documents/:id`, `POST /api/documents`, `PUT /api/documents/:id`, `DELETE /api/documents/:id`.
- **Pengingat:** `GET /api/reminders`.
- **OCR & Klasifikasi:** `POST /api/ocr` (menerima berkas citra dan opsional `extraction_mode: "HYBRID" | "BASELINE"`, mengembalikan `classification`, `extractedText`, dan `extractedData`), `POST /api/documents/confirm-ocr` (konfirmasi review pengguna untuk menyimpan dokumen).

---

## 14. Rancangan Antarmuka Mobile dan Prototipe Web

- Spesifikasi antarmuka mobile didokumentasikan di [`mobile-app/mobile-app-design.md`](mobile-app/mobile-app-design.md).
- Prototipe web interaktif **PindaiMasa** dapat diakses pada folder [`tampilan/index.html`](tampilan/index.html).

---

## 15. Keamanan, Privasi, dan Manajemen Risiko

| Risiko yang Diantisipasi | Dampak | Strategi Penanganan Sistem |
|---|---|---|
| **Akses data antar pengguna** | Kebocoran data pribadi (PII) | Diterapkan otentikasi JWT dan filter `WHERE user_id = req.user.id` pada seluruh query. |
| **Penyimpanan citra dokumen identitas** | Risiko kebocoran foto identitas | File gambar sementara langsung dihapus (*unlink*) setelah OCR selesai dieksekusi. |
| **Klasifikasi salah menebak kategori** | Aturan ekstraksi dan pengingat keliru | Ditetapkan ambang keyakinan $\ge 70\%$ dan verifikasi formulir review oleh pengguna. |
| **Label dokumen rusak akibat salah baca OCR** | Gagal mengekstrak atribut tanggal/nomor | Diterapkan algoritma *Levenshtein Distance* ($\ge 0.75$) pada metode HIE beserta konfirmasi pengguna (*human-in-the-loop*). |

---

## 16. Rencana Pengujian dan Evaluasi

Panduan skenario pengujian didokumentasikan pada [`testing/test-plan.md`](testing/test-plan.md).

- **Pengujian Fungsional Blackbox:** Menguji seluruh use case autentikasi, klasifikasi, OCR, CRUD, dan pengingat.
- **Pengujian Keamanan Akses:** Verifikasi bahwa Pengguna A tidak dapat melihat dokumen Pengguna B (`test-auth-isolation.ts`).
- **Evaluasi Klasifikasi Dokumen:** Accuracy, Precision, Recall, F1-Score, dan Confusion Matrix 3 kelas (`KTP`, `SIM`, `STNK`).
- **Evaluasi Komparatif Ekstraksi HIE vs Baseline:** Membandingkan *Exact-Match Accuracy* antara metode **HIE (Regex + Levenshtein Distance)** dan **Baseline (Regex murni)** (`test-all-extractions.ts`).

---

## 17. Urutan 8 Tahapan Implementasi

1. **Audit Backend dan Database Saat Ini**  
   *Output:* Verifikasi kesesuaian `server.ts`, `db.ts`, route, tabel MySQL, dan skrip migrasi `migrate.ts`.
2. **Autentikasi dan Kepemilikan Data**  
   *Output:* Registrasi, login, hash bcrypt, middleware JWT, penambahan `user_id` pada `documents`. Dua akun uji tidak dapat saling mengakses dokumen.
3. **Menyiapkan Dataset Dokumen Resmi (KTP-el, SIM, STNK)**  
   *Output:* Koleksi dataset uji berlabel (KTP-el, SIM, STNK) dengan variasi pencahayaan dan kondisi citra riil.
4. **Membangun Modul Klasifikasi Berbasis Fitur Teks OCR**  
   *Output:* Modul klasifikasi otomatis di `classification.service.ts` dengan *Confidence Threshold* $\ge 0.70$.
5. **Integrasi Klasifikasi, OCR, dan HIE (Regex + Levenshtein Distance)**  
   *Output:* Pipeline: Prapemrosesan Sharp $\rightarrow$ OCR Tesseract $\rightarrow$ Klasifikasi $\rightarrow$ HIE 3 jenis dokumen (`HYBRID` vs `BASELINE`) $\rightarrow$ Konfirmasi hasil.
6. **Mengembangkan Fitur Kamera dan Galeri pada Mobile App**  
   *Output:* Layar pemindaian mobile dengan kamera native, pratinjau, retake, dan form review.
7. **Penyimpanan Aman dan Event Reminder Siklus Penuh**  
   *Output:* Sinkronisasi jadwal pengingat SIM (5 tahunan), STNK (siklus ganda PKB 1 tahunan & Plat 5 tahunan), dan KTP-el (0 pengingat).
8. **Pengujian dan Evaluasi Tugas Akhir**  
   *Output:* Laporan hasil pengujian komprehensif untuk Bab IV dan Bab V naskah Tugas Akhir.

---

## 18. Panduan Bimbingan Akademik dan Checklist Proposal

### Penjelasan Singkat untuk Dosen Pembimbing (Elevator Pitch)
> *"Penelitian ini membangun aplikasi mobile pengelolaan dokumen resmi Indonesia (**PindaiMasa** untuk **KTP-el, SIM, dan STNK**) multi-user berbasis Event Reminder otomatis. Sistem memadukan prapemrosesan citra Sharp, OCR Tesseract.js, klasifikasi otomatis berbasis pembobotan fitur teks & pola struktural OCR, serta Hybrid Information Extraction (HIE) yang menggabungkan Regular Expression dan Levenshtein Distance ($\ge 0.75$) untuk mengekstrak nomor dokumen, nama, dan tanggal masa berlaku meskipun terdapat derau pembacaan OCR. Pengguna memvalidasi hasil ekstraksi sebelum disimpan secara terisolasi per akun pengguna, lalu sistem menyinkronkan jadwal pengingat siklus penuh sesuai karakteristik regulasi tiap dokumen (KTP seumur hidup, SIM 5 tahunan, serta STNK siklus ganda pajak tahunan PKB dan ganti plat 5 tahunan)."*

### Checklist Kesiapan Proposal & Source Code Tugas Akhir
- [x] Latar belakang, rumusan masalah, tujuan, dan manfaat (Teoritis & Praktis) fokus pada 3 dokumen resmi (**KTP-el, SIM, STNK**).
- [x] Arsitektur multi-user, diagram alur, use case, dan ERD selesai dimodelkan.
- [x] Skema database dan relasi 5 tabel (`users`, `documents`, `extraction_results`, `document_versions`, `reminders`) selaras dengan kode Backend.
- [x] Algoritma *Levenshtein Distance* dan mode komparatif (`HYBRID` vs `BASELINE`) telah diimplementasikan dan lulus uji 100% di `test-all-extractions.ts`.
