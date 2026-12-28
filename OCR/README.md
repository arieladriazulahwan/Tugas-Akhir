# Modul Model dan Pelatihan OCR (Optical Character Recognition)
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

Direktori ini (`/OCR`) merupakan wadah sentral untuk penyimpanan **model bahasa OCR**, dataset citra dokumen spesimen riset, skrip generasi & augmentasi citra, dan notebook integrasi Google Colab / Drive.

---

## 1. Struktur Direktori

```
OCR/
├── ind.traineddata         # Model bahasa Indonesia (Tesseract LSTM)
├── eng.traineddata         # Model bahasa Inggris (Pendukung token tanggal internasional)
├── models/                 # Tempat penyimpanan checkpoint model & bobot hasil fine-tuning
├── dataset/                # Dataset citra dokumen sasaran untuk evaluasi & pelatihan
│   ├── sim/                # Dataset citra SIM (A, B, C) + label .gt.txt (50 dokumen sumber)
│   ├── stnk/               # Dataset citra STNK Kendaraan Bermotor + label .gt.txt (50 dokumen sumber)
│   ├── pbb/                # Dataset citra SPPT PBB-P2 + label .gt.txt (50 dokumen sumber)
│   ├── augmented/          # Variasi terukur kondisi baik, buram, miring, dan gelap
│   ├── ground_truth.json   # Anotasi entitas & pembagian split ketat (50% train / 10% val / 40% test)
│   └── dataset_manifest.csv
├── scripts/                # Skrip generasi dataset, augmentasi citra, pelatihan & evaluasi Colab
│   ├── augment_dataset.py
│   ├── generate_synthetic_dataset.py       # Generator 150 spesimen riset bebas PII (600 citra total)
│   ├── prepare_tesstrain_lines.py          # Ekstraktor potongan 1-baris train+val untuk tesstrain
│   ├── evaluate_ocr_test_split.py          # Benchmark CER/WER Baseline vs Fine-Tuned pada split test
│   ├── PindaiMasa_Colab_Drive_Setup.ipynb  # Notebook penghubung awal Google Drive & Colab
│   └── PindaiMasa_Colab_Training.ipynb     # Notebook lengkap siap-pakai training & evaluasi di Colab
└── README.md               # Dokumentasi panduan modul OCR
```

> **Batasan Ruang Lingkup:** Dokumen kependudukan berlaku seumur hidup seperti KTP-el (`SEUMUR HIDUP`) berada di luar cakupan pengingat masa berlaku rutin PindaiMasa. Apabila diunggah ke aplikasi, backend secara otomatis mendeteksi penanda tersebut, menghapus berkas sementara, dan mengembalikan penolakan ramah (`out_of_scope`).

---

## 2. Integrasi Otomatis dengan Backend

Backend (`/Backend/src/services/ocr.service.ts`) telah dikonfigurasi untuk **secara otomatis mendeteksi dan memuat model dari folder ini** melalui fungsi `getOcrLangPath()`, serta menerapkan *preprocessing* citra Sharp (`EXIF auto-rotate` -> resize lebar `2400px` -> `grayscale` -> `normalize` -> `sharpen` -> `border padding 30px` putih) dan pengenalan bertingkat multi-PSM (`PSM.SPARSE_TEXT` dengan fallback `PSM.SINGLE_BLOCK`):

1. **Prioritas Pencarian Model:**
   - Variabel lingkungan `OCR_LANG_PATH` pada file `Backend/.env` (default: `../OCR`).
   - Direktori root `/OCR` (mencari file `.traineddata`).
   - Direktori subfolder `/OCR/models`.
   - Direktori lokal fallback pada `/Backend`.

2. **Keuntungan Integrasi Ini:**
   - **Offline & Cepat:** Backend langsung membaca file `.traineddata` lokal dari folder ini tanpa perlu mengunduh ulang dari internet saat server dinyalakan.
   - **Plug-and-Play:** Setiap kali model baru selesai dilatih (misal: penyesuaian font SIM, STNK, atau SPPT PBB-P2), Anda cukup meletakkan file `.traineddata` baru di folder ini, dan backend akan langsung menggunakannya.

---

## 3. Format Model yang Didukung

| Tipe Model | Format Berkas | Keterangan |
|---|---|---|
| **Tesseract OCR Engine** | `*.traineddata` | Model LSTM Tesseract (`ind+eng`, misal `ind.traineddata`, `eng.traineddata`, `custom.traineddata`) untuk pembacaan teks SIM, STNK, dan SPPT PBB-P2. |

---

## 4. Panduan Penyusunan Dataset & Evaluasi Penelitian (Bab III)

Sesuai proposal revisi tugas akhir:
1. **Sensitivitas Data Pribadi:** Seluruh spesimen sintetis mengikuti tata letak asli dokumen Indonesia (**SIM Korlantas merah-putih**, **lembar STNK 2-kolom dwibahasa & SKPD PKB**, serta **blangko SPPT PBB-P2 bertabel NJOP**) menggunakan data fiktif bebas PII dan penanda eksplisit **`SPESIMEN RISET`** (termasuk variasi STNK 5-tahunan tanpa SKPD untuk menguji penurunan otomatis jatuh tempo PKB tahunan).
2. **Skala Dataset:** **150 dokumen sumber** (`50 SIM`, `50 STNK`, `50 SPPT PBB-P2`), diaugmentasi ke 4 kondisi (`baik`, `buram`, `miring`, `gelap`) sehingga total berjumlah **600 citra**.
3. **Pemisahan Data Ketat (Source-Document Split):**
   - `train`: **50%** (`75` dokumen sumber / `300` citra)
   - `validation`: **10%** (`15` dokumen sumber / `60` citra)
   - `test`: **40%** (`60` dokumen sumber / `240` citra)
   Tanpa duplikasi dokumen sumber lintas split agar terbebas dari *data leakage*.
4. **Metrik Evaluasi & Uji Statistik:**
   - **CER & WER:** Mengukur kualitas pembacaan teks mentah OCR.
   - **Klasifikasi Dokumen & Peran Tanggal 4 Kelas:** (`PBB_ANNUAL_DUE`, `STNK_PKB_ANNUAL`, `FIVE_YEAR_EXPIRY`, `NON_EXPIRY_DATE` pada ambang $\tau_c = 0.70$).
   - **Ablasi Dual-Metric HIE ($\tau_s = 0.75$):** Membandingkan skema `BASELINE`, `BASELINE_NORM`, dan `HYBRID` (`Precision`, `Recall`, `F1-Score`, `Exact-Match Accuracy`, latensi rata-rata ms/dokumen) disertai uji signifikansi berpasangan **McNemar** ($\chi^2 > 3.841$, $p < 0.05$) melalui `npm run test:evaluate` di folder `Backend/`.
