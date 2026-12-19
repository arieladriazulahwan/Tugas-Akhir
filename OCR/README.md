# Modul Model dan Pelatihan OCR (Optical Character Recognition)
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

Direktori ini (`/OCR`) merupakan wadah sentral untuk penyimpanan **model OCR yang dilatih**, dataset citra dokumen, skrip pelatihan (*training*), dan evaluasi akurasi ekstraksi karakter.

---

## 1. Struktur Direktori

```
OCR/
├── ind.traineddata         # Model bahasa Indonesia (Baseline / Fine-Tuned)
├── eng.traineddata         # Model bahasa Inggris (Baseline / Kamus Pendukung)
├── models/                 # Tempat penyimpanan checkpoint model & bobot hasil latih
├── dataset/                # Dataset citra dokumen untuk pelatihan dan evaluasi
│   ├── ktp/                # Dataset citra KTP-el + label .gt.txt
│   ├── sim/                # Dataset citra SIM (A, B, C) + label .gt.txt
│   ├── stnk/               # Dataset citra STNK Kendaraan Bermotor + label .gt.txt
│   ├── augmented/          # Variasi kondisi baik, buram, miring, dan gelap
│   ├── ground_truth.json   # Anotasi entitas & pembagian split (train/val/test)
│   └── dataset_manifest.csv
├── scripts/                # Skrip pelatihan, augmentasi citra, dan evaluasi CER/WER
│   ├── augment_dataset.py
│   ├── generate_synthetic_dataset.py       # Generator spesimen sintetis (tanpa PII)
│   └── PindaiMasa_Colab_Drive_Setup.ipynb  # Notebook penghubung Google Drive & Colab
└── README.md               # Dokumentasi panduan modul OCR
```

---

## 2. Integrasi Otomatis dengan Backend

Backend (`/Backend/src/services/ocr.service.ts`) telah dikonfigurasi untuk **secara otomatis mendeteksi dan memuat model dari folder ini** melalui fungsi `getOcrLangPath()`:

1. **Prioritas Pencarian Model:**
   - Variabel lingkungan `OCR_LANG_PATH` pada file `Backend/.env` (default: `../OCR`).
   - Direktori root `/OCR` (mencari file `.traineddata`).
   - Direktori subfolder `/OCR/models`.
   - Direktori lokal fallback pada `/Backend`.

2. **Keuntungan Integrasi Ini:**
   - **Offline & Cepat:** Backend langsung membaca file `.traineddata` lokal dari folder ini tanpa perlu mengunduh ulang dari internet saat server dinyalakan.
   - **Plug-and-Play:** Setiap kali model baru selesai dilatih (misal: penyesuaian font KTP atau teks SIM), Anda cukup meletakkan file `.traineddata` baru di folder ini, dan backend akan langsung menggunakannya.

---

## 3. Format Model yang Didukung

| Tipe Model | Format Berkas | Keterangan |
|---|---|---|
| **Tesseract OCR Engine** | `*.traineddata` | Model LSTM Tesseract (misal: `ind.traineddata`, `eng.traineddata`, `custom.traineddata`) untuk pembacaan teks KTP-el, SIM, dan STNK. |

---

## 4. Panduan Penyusunan Dataset Penelitian

Sesuai dokumen perancangan tugas akhir:
1. **Sensitivitas Data Pribadi:** Gunakan citra spesimen/dummy resmi atau pastikan data sensitif responden telah disamarkan.
2. **Pemisahan Data (Split):** Bagi data secara ketat menjadi `train` (70%), `validation` (15%), dan `test` (15%) tanpa adanya duplikasi citra dokumen antar pembagian.
3. **Metrik Evaluasi:**
   - **CER (Character Error Rate):** $\text{CER} = \frac{S + D + I}{N}$
   - **WER (Word Error Rate):** Mengukur ketepatan kata.
   - **Field Exact-Match Accuracy:** Menguji apakah entitas (NIK, No. SIM, Masa Berlaku) berhasil diekstrak 100% tepat oleh modul HIE.

