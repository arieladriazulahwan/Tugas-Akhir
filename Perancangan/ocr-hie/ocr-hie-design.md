# Rancangan OCR dan Hybrid Information Extraction
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

## 1. Tujuan

Rancangan ini menjelaskan proses pengenalan citra dokumen, klasifikasi jenis dokumen otomatis, pengenalan teks (OCR), dan ekstraksi informasi terstruktur pada aplikasi **PindaiMasa** untuk 3 jenis dokumen resmi Indonesia: **KTP-el, SIM, dan STNK**.

Tujuan utamanya adalah:
1. Membantu pengguna menginput data dokumen secara praktis tanpa harus mengetik manual seluruh informasi.
2. Memprediksi jenis dokumen secara otomatis berbasis pembobotan fitur teks dan pola hasil OCR tanpa mewajibkan pengguna memilih kategori terlebih dahulu.
3. Menemukan tanggal kedaluwarsa atau masa berlaku untuk penjadwalan Event Reminder.
4. Menerapkan prinsip *human-in-the-loop*: hasil ekstraksi wajib diperiksa dan dikonfirmasi pengguna sebelum disimpan ke basis data.

---

## 2. Ruang Lingkup dan Target Entitas Dokumen

Sistem mendukung 3 kategori dokumen identitas resmi Indonesia dengan target entitas ekstraksi sebagai berikut:

| Jenis Dokumen | Karakteristik Masa Berlaku | Target Bidang yang Diekstrak |
|---|---|---|
| **KTP-el** | Seumur Hidup (*Lifetime*); tidak ada tanggal kedaluwarsa tahunan. | NIK (16 digit), Nama Lengkap, Tempat & Tanggal Lahir, Jenis Kelamin, Alamat, Pekerjaan. |
| **SIM** | Berlaku 5 tahun sejak tanggal penerbitan. | Golongan SIM (A, B, C, D), Nomor SIM (14 digit), Nama Pemilik, Tempat/Tgl Lahir, Alamat, Tanggal Kedaluwarsa. |
| **STNK** | Siklus ganda: Pajak Tahunan (PKB 1 thn) & Ganti Plat (5 thn). | Nomor Registrasi (Plat Polisi), Nama Pemilik, Merk/Tipe Kendaraan, Tanggal Pajak Tahunan, Tanggal Masa Berlaku STNK (5 tahun). |

---

## 3. Komponen Teknologi

```
Citra Masukan ──► [1. Preprocessing Sharp] ──► [2. Tesseract.js OCR (ind+eng)]
                                                        │
                                                        ▼ (Raw Text)
                                             [3. Klasifikasi Fitur Teks OCR]
                                                        │
                      ┌─────────────────────────────────┴─────────────────────────────────┐
                      ▼ (Confidence >= 0.70)                                              ▼ (Confidence < 0.70)
              Auto-Selected Type                                                  Pilih Jenis Manual
                      │                                                                   │
                      └─────────────────────────────────┬─────────────────────────────────┘
                                                        ▼
                                             [4. HIE Engine Spesifik]
                                     (Regex + Levenshtein Distance >= 0.75)
                                          (Parser KTP-el / SIM / STNK)
                                                        │
                                                        ▼
                                             [5. Form Review & Konfirmasi]
```

### 3.1 Prapemrosesan Citra (Image Preprocessing)
Menggunakan library **Sharp** pada Node.js untuk membersihkan gangguan visual:
- **Auto-rotate:** Memperbaiki orientasi gambar berdasarkan metadata EXIF.
- **Resize:** Menstandarkan resolusi lebar maksimum 2000px agar efisien diproses OCR.
- **Grayscale & Normalization:** Mengubah citra berwarna menjadi abu-abu dan merentangkan kontras histogram.
- **Sharpen:** Mempertajam tepi karakter font untuk mempermudah deteksi glyph OCR.
- **Pembersihan File Sementara:** File citra sementara langsung dihapus (*unlink*) setelah proses ekstraksi selesai demi keamanan data pribadi.

### 3.2 Klasifikasi Dokumen Otomatis (Document Classification)
- **Tujuan:** Mengenali kategori dokumen (KTP-el, SIM, atau STNK) secara otomatis dari teks mentah hasil OCR.
- **Pendekatan Model:** Menggunakan pembobotan fitur kata kunci dan pola struktural hasil OCR (*Rule & Feature Weighting* sesuai Persamaan 2.1a & 2.1b), yang ringan dan tidak membutuhkan komputasi GPU berat.
- **Ambang Batas Keyakinan (*Confidence Threshold*):**
  - Jika $\text{Confidence Score} \ge 0.70$ (70%): Sistem mengelompokkan dokumen secara otomatis.
  - Jika $\text{Confidence Score} < 0.70$: Sistem menandai peringatan dan meminta pengguna mengonfirmasi/memilih kategori secara manual di formulir review.

### 3.3 Optical Character Recognition (OCR) & Direktori Model (`/OCR`)
- Engine OCR menggunakan **Tesseract.js** yang dikonfigurasi untuk memuat traineddata bahasa Indonesia dan Inggris (`ind+eng`).
- **Lokasi Model & Pelatihan:** Seluruh model OCR hasil latih diletakkan di direktori terpusat `/OCR` (`OCR/ind.traineddata`, `OCR/eng.traineddata`, dan subfolder `OCR/models/`).
- **Integrasi Backend:** Backend (`ocr.service.ts`) mendeteksi model OCR secara dinamis melalui fungsi `getOcrLangPath()` dan variabel lingkungan `OCR_LANG_PATH=../OCR` sehingga model dapat dimuat secara offline dan cepat.
- Output OCR berupa teks mentah (*raw text*) beserta koordinat baris jika diperlukan.

### 3.4 Hybrid Information Extraction (HIE)
HIE memadukan aturan pola (*Regular Expression*), pencocokan kemiripan label berbasis *Levenshtein Distance* ($\text{Similarity} \ge 0.75$), dan validasi kalender:

1. **Aturan Pola (Rule-based Regex):**
   - Format NIK (16 digit): `\b\d{16}\b`
   - Format Nomor SIM (14 digit): `\b\d{4}-\d{4}-\d{6}\b`
   - Format Nomor Polisi STNK: `\b[A-Z]{1,2}\s*\d{1,4}\s*[A-Z]{1,3}\b`
   - Format Tanggal STNK Ganda: Tanggal Ketetapan Pajak PKB Tahunan vs Tanggal Masa Berlaku STNK 5 Tahun.
   - Normalisasi Tanggal Multi-Format: Mengonversi `DD-MM-YYYY`, `DD/MM/YYYY`, `YYYY-MM-DD`, maupun format nama bulan dwibahasa (misal: `15 AUG 1990`, `15 AGS / AUG 2028`) ke standar ISO `YYYY-MM-DD`.

2. **Pencocokan Label Berbasis *Levenshtein Distance* ($\ge 0.75$):**
   - Pencocokan label seperti `NAMA`, `TEMPAT/TGL LAHIR`, `BERLAKU HINGGA`, `NOMOR REGISTRASI`, `NAMA PEMILIK`, `JATUH TEMPO PAJAK`, `BERLAKU SAMPAI` tetap berhasil meskipun mengalami derau salah baca karakter OCR (misal `"8ERLAKU HING6A"`, `"N0M0R REGISTRAS1"`).
   - Mengatasi salah baca karakter OCR tipikal pada digit angka (misal: huruf `O` terbaca `0`, `I` terbaca `1`, `B` terbaca `8`, `S` terbaca `5`).
   - Menyediakan opsi mode `"HYBRID"` vs `"BASELINE"` (*Regex* murni) untuk pengujian komparatif Bab IV.

3. **Penyelarasan & Konfirmasi Pengguna:**
   - Menyertakan array `warnings` jika tanggal masa berlaku dideteksi tanpa label eksplisit atau format nomor kurang meyakinkan.
   - Hasil ekstraksi tidak pernah disimpan secara diam-diam; pengguna wajib memeriksa form review sebelum data masuk ke database.

---

## 4. Catatan Penyusunan Dataset dan Evaluasi

1. **Pengumpulan Dataset:**
   - Dataset gambar KTP-el, SIM, dan STNK harus mewakili kondisi riil (variasi pencahayaan, kemiringan sudut wajar, dan resolusi kamera ponsel).
   - Hak cipta dan perlindungan privasi harus dijaga (dokumen asli peserta penelitian harus disamarkan/disensor datanya atau menggunakan spesimen dummy resmi).
2. **Pemisahan Data (Split Data):**
   - Data pelatihan (*train*), validasi (*val*), dan pengujian (*test*) harus berasal dari dokumen yang berbeda secara independen. Tidak boleh memasukkan foto dokumen yang sama (walau beda sudut foto) ke dalam data latih dan data uji untuk menghindari bias (*data leakage*).
3. **Metrik Evaluasi Penelitian:**
   - **Klasifikasi Dokumen:** Accuracy, Precision, Recall, F1-Score, dan Confusion Matrix untuk 3 kelas (KTP-el, SIM, STNK).
   - **Ekstraksi Informasi (HIE):** Exact-Match Accuracy untuk setiap field data dibandingkan terhadap ground truth.
