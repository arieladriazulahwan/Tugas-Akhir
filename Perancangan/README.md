# PindaiMasa — Rancang Bangun Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB Menggunakan Optical Character Recognition, Hybrid Information Extraction, dan Event Reminder

> **Dokumen Induk Perancangan Tugas Akhir (Revisi Proposal)**  
> Pusat dokumentasi perancangan sistem, arsitektur berlapis, basis data relasional 5 tabel, Dual-Metric HIE, klasifikasi 4 peran tanggal, serta desain pengujian ablasi & Uji McNemar.

---

## 1. Identitas Proyek dan Ringkasan Revisi

| Parameter | Spesifikasi |
|---|---|
| **Nama Aplikasi** | **PindaiMasa** |
| **Judul Proposal** | Rancang Bangun Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB Menggunakan *Optical Character Recognition*, *Hybrid Information Extraction*, dan *Event Reminder* |
| **Dokumen Target** | **SIM** (siklus 5 tahunan), **STNK** (siklus ganda PKB 1 tahunan & Plat 5 tahunan), dan **SPPT PBB-P2** (siklus tahunan); **KTP-el** (seumur hidup) dikenali dan ditolak ramah di luar cakupan pengingat (*unlink* otomatis) |
| **Frontend Mobile** | React Native (Expo Router) + TypeScript (`expo-secure-store`, `expo-image-picker`, `expo-notifications`) |
| **Backend REST API** | Node.js, Express.js, TypeScript, JWT, Zod, Multer |
| **Database** | MySQL 8.0+ (`dokumen_masa_berlaku`: `users`, `documents`, `extraction_results`, `document_versions`, `reminders`) |
| **Prapemrosesan & OCR** | **Sharp** (auto-rotate, lebar 2.400px, grayscale, normalize, sharpen, **border padding 30px**) + **Tesseract OCR** (`ind+eng`) **multi-PSM bertingkat** (`SPARSE_TEXT` $\rightarrow$ `SINGLE_BLOCK`) |
| **Klasifikasi Peran Tanggal** | 4 kelas target (`PBB_ANNUAL_DUE`, `STNK_PKB_ANNUAL`, `FIVE_YEAR_EXPIRY`, `NON_EXPIRY_DATE`), ambang keyakinan $\tau_c = 0{,}70$ (Persamaan 1) |
| **Metode Ekstraksi** | **Dual-Metric HIE** (*Levenshtein Distance* + *Normalized Partial Substring Alignment*, $\tau_s = 0{,}75$, Persamaan 2–4), konteks lintas baris, perbaikan angka, Regex & penurunan PKB tahunan STNK |
| **Event Reminder** | Penjadwalan berjarak aktif $\le 1$ tahun (`H-30`, `H-14`, `H-7..H-1`, `Hari-H`, `H+1..H+7` & mingguan) + *Audit Trail* |
| **Privasi (UU PDP)** | Penghapusan foto sementara otomatis pasca-OCR (`unlink`) & penyamaran identitas sensitif (`PII masking`) pada `extraction_results.raw_text` |
| **Korpus & Uji** | `150` dokumen spesimen `SPESIMEN RISET` (`50 SIM, 50 STNK, 50 PBB`) $\times 4$ kondisi (`Baik, Buram, Gelap, Miring`) = `600` citra (split `75/15/60`); studi ablasi 3 skema (`BASELINE`, `BASELINE_NORM`, `HYBRID`) + **Uji McNemar** ($\chi^2 > 3{,}841$, $p < 0{,}05$) |

### Status Implementasi Aktual

- [x] **Skema Database 5 Tabel & Migrasi (`Backend/database/schema.sql`, `Backend/src/migrate.ts`)**: ENUM `('SIM', 'STNK', 'PBB')`, `expiry_date`, `annual_due_date`, dan kolom `date_role_confidence` pada `extraction_results`.
- [x] **Preprocessing Sharp + Multi-PSM Tesseract (`ocr.service.ts`)**: Resize 2.400px + border padding putih 30px + bertingkat `SPARSE_TEXT` $\rightarrow$ `SINGLE_BLOCK`.
- [x] **Deteksi & Penolakan Ramah KTP-el Seumur Hidup (`classification.service.ts`, `ocr.routes.ts`)**: Pengenalan penanda `SEUMUR HIDUP` / `KTP`, penghapusan berkas sementara, dan respons `out_of_scope: true`.
- [x] **Pemilah 4 Peran Tanggal & Dual-Metric HIE (`classification.service.ts`, `information-extraction.service.ts`)**: Klasifikasi `PBB_ANNUAL_DUE`, `STNK_PKB_ANNUAL`, `FIVE_YEAR_EXPIRY`, `NON_EXPIRY_DATE`, *Partial Substring Alignment*, cross-line lookup, parser SPPT PBB (NOP 18 digit, Tahun Pajak, Penetapan vs Jatuh Tempo), dan *PII masking*.
- [x] **Event Reminder & Audit Trail (`reminder.service.ts`, `document.routes.ts`, `reminder.routes.ts`)**: Interval `H-30` s.d. `H+7` & mingguan, filter `?within_days=365`, serta simulasi pergeseran tanggal (`referenceDate`).
- [x] **Evaluasi Bab IV (`evaluate-bab4.ts`, `test-all-extractions.ts`, `test-ocr-pipeline.ts`)**: Confusion matrix 3 dokumen + 4 peran tanggal, ablasi 3 skema (`Precision, Recall, F1, Exact-Match, Latency`), dan Uji McNemar berpasangan.
- [x] **Aplikasi Mobile (`Mobile/`) & Prototipe Web (`Perancangan/tampilan/`)**: Seluruh layar, formulir manual, pemindaian OCR + HITL review, penolakan KTP-el, serta panduan resmi Korlantas/Samsat/Bapenda.
- [x] **Generator Dataset Sintetis (`/OCR/scripts/`)**: 150 dokumen sumber (`SPESIMEN RISET`) $\times 4$ kondisi = 600 citra dengan split `50/10/40`.
- [ ] **Pelatihan Fine-Tuning Model OCR (`/OCR`)**: Belum dijalankan (*ditunda hingga fase pelatihan model berikutnya*).

---

## 2. Daftar Dokumen Perancangan

- [`diagram/arsitektur.mmd`](diagram/arsitektur.mmd) — Arsitektur Multi-Tier 4 lapisan sistem.
- [`diagram/alur-sistem.mmd`](diagram/alur-sistem.mmd) — Diagram alir pemrosesan dokumen (termasuk cabang penolakan KTP-el & klasifikasi 4 peran tanggal).
- [`diagram/erd.mmd`](diagram/erd.mmd) — Entity Relationship Diagram 5 tabel MySQL (`dokumen_masa_berlaku`).
- [`diagram/use-case.mmd`](diagram/use-case.mmd) — Use Case Diagram interaksi pengguna & penjadwal notifikasi.
- [`databases/schema.sql`](databases/schema.sql), [`databases/seed.sql`](databases/seed.sql), [`databases/data-dictionary.md`](databases/data-dictionary.md) — Rancangan skema, data uji, dan kamus data MySQL.
- [`api/api-specification.md`](api/api-specification.md) — Kontrak endpoint REST API.
- [`ocr-hie/ocr-hie-design.md`](ocr-hie/ocr-hie-design.md) — Detail matematis & arsitektur OCR, klasifikasi peran tanggal, dan Dual-Metric HIE.
- [`event-reminder/event-reminder-design.md`](event-reminder/event-reminder-design.md) — Spesifikasi siklus pengingat $\le 1$ tahun SIM, STNK, dan PBB.
- [`mobile-app/mobile-app-design.md`](mobile-app/mobile-app-design.md) — Rancangan antarmuka React Native (`Mobile/`).
- [`testing/test-plan.md`](testing/test-plan.md) — 5 skenario pengujian Black-Box, CER/WER, 4 peran tanggal, ablasi + McNemar, dan simulasi tanggal.
- [`tampilan/index.html`](tampilan/index.html) — Prototipe web interaktif selaras revisi proposal.
