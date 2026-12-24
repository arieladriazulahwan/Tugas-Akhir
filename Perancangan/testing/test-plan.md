# Rencana Pengujian & Evaluasi Eksperimental (PindaiMasa)

Dokumen ini memetakan lima skenario pengujian yang selaras dengan **Bab III Bagian 3.3.3 Revisi Proposal**.

## 1. Ringkasan 5 Skenario Evaluasi

1. **Pengujian Fungsionalitas, Privasi, dan Isolasi Akun (`Black-Box Testing` & `test:auth` / `test:api`):**
   - Verifikasi registrasi, login JWT, CRUD **SIM, STNK, SPPT PBB**, dan penolakan penyimpanan `KTP` di REST API (`/api/documents` $\rightarrow$ `400`).
   - Verifikasi unggah foto KTP-el pada `POST /api/ocr` menghasilkan pesan penolakan ramah (`out_of_scope: true`), **menghapus foto sementara (`unlink`)**, dan tidak membangkitkan jadwal reminder.
   - Verifikasi *PII masking* pada `extraction_results.raw_text` (penyamaran No. SIM, NOP 18 digit, alamat) dan isolasi penuh akses data antara User A (`budi@example.com`) dan User B (`siti@example.com`).
2. **Evaluasi Kinerja Pembacaan Teks OCR pada 4 Kondisi Citra (`CER` & `WER`):**
   - Membandingkan model Tesseract bawaan terhadap model hasil penyesuaian (*fine-tuning*) berbasis baris teks pada **240 citra uji baru** (60 *Baik*, 60 *Buram*, 60 *Gelap/Redup*, 60 *Miring*) memakai prapemrosesan Sharp (lebar `2.400 px`, `border padding 30 px`, `grayscale`, `normalize`, `sharpen`) dan *multi-PSM* bertingkat (`SPARSE_TEXT` $\rightarrow$ `SINGLE_BLOCK`).
3. **Evaluasi Klasifikasi 4 Peran Tanggal & Ekstraksi Informasi:**
   - Mengukur ketepatan pemilahan 4 kelas target (`PBB_ANNUAL_DUE`, `STNK_PKB_ANNUAL`, `FIVE_YEAR_EXPIRY`, `NON_EXPIRY_DATE`) dengan ambang keyakinan $\tau_c = 0{,}70$ menggunakan metrik **Precision**, **Recall**, **F1-Score**, dan **Exact-Match Accuracy**.
4. **Studi Ablasi Tiga Skema & Uji Statistik McNemar (`evaluate-bab4.ts`):**
   - Membandingkan tiga skema pasca-OCR pada teks keluaran OCR yang sama:
     - **Skema 1 (`BASELINE`):** Pencocokan label eksak dan Regex murni.
     - **Skema 2 (`BASELINE_NORM`):** Penambahan perbaikan huruf mirip angka (`O->0`, `I/l->1`, `Z->2`, `S->5`, `G->6`, `B->8`).
     - **Skema 3 (`HYBRID`):** Metode lengkap *Dual-Metric* (*Levenshtein* + *Normalized Partial Substring Alignment* $\tau_s = 0{,}75$) + konteks lintas baris + perbaikan angka + Regex + penurunan PKB tahunan STNK.
   - Mencatat selisih *F1-Score*, *Exact-Match Accuracy*, rata-rata *latency* (`ms/dok`), dan nilai $\chi^2$ **Uji McNemar** ($\chi^2 > 3{,}841$, $p < 0{,}05$).
5. **Pengujian Simulasi Event Reminder & Riwayat Pembaruan (*Date-Offset Simulation*):**
   - Memverifikasi ketepatan pemicu jadwal pada jarak `H-30`, `H-14`, `H-7` s.d. `H-1`, `Hari-H`, dan `H+1` s.d. `H+7` (plus mingguan) untuk tagihan tahunan SPPT PBB, pajak PKB STNK, dan tahun terakhir SIM/STNK 5 tahunan, serta memastikan perpanjangan dokumen membatalkan reminder `PENDING` lama dan mencatat riwayat ke `document_versions`.

## 2. Perintah Eksekusi Pengujian Otomatis (`Backend/`)

| Perintah | Ruang Lingkup |
|---|---|
| `npm run test:extraction` | Dual-Metric, penolakan KTP-el, PII masking, parser SIM/STNK/PBB, penurunan PKB, & simulasi reminder |
| `npm run test:ocr` | Pipeline Sharp (`2400px + 30px padding`) $\rightarrow$ Tesseract multi-PSM $\rightarrow$ HIE (SIM, PBB, KTP reject) |
| `npm run test:evaluate` | Matriks klasifikasi 3 dokumen + 4 peran tanggal, ablasi 3 skema (`latency ms`), & Uji McNemar |
| `npm run test:auth` | Uji isolasi kepemilikan data per akun pada MySQL *(butuh MySQL aktif)* |
| `npm run test:api` | Uji HTTP end-to-end REST API, `unlink`, `out_of_scope` KTP-el, CRUD, & `document_versions` *(butuh MySQL & server aktif)* |
