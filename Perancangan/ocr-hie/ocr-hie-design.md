# Rancangan OCR, Klasifikasi Peran Tanggal, dan Dual-Metric HIE
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

## 1. Tujuan & Cakupan Dokumen

Modul ini mengotomatiskan pembacaan teks foto dokumen (**SIM**, **STNK**, dan **SPPT PBB-P2**), memilah peran kandidat tanggal ke dalam empat kelas target, serta mengekstrak entitas kunci secara tahan derau (*noise-tolerant*) sebelum ditinjau oleh pengguna (*Human-in-the-Loop*).

| Jenis Dokumen | Karakteristik Siklus | Entitas Sasaran HIE |
|---|---|---|
| **SIM** | Berlaku 5 tahun (Perpol No. 5/2021). | Golongan SIM, Nomor SIM 14 digit, Nama, TTL, Alamat, Masa Berlaku 5 Tahunan (`FIVE_YEAR_EXPIRY`). |
| **STNK** | Siklus ganda (UU No. 22/2009): PKB 1 Thn & Plat TNKB 5 Thn. | Nomor Registrasi/Plat, Nama Pemilik, Merek/Tipe, No. Rangka/Mesin, Pajak Tahunan PKB (`STNK_PKB_ANNUAL`, termasuk penurunan otomatis dari tanggal-bulan 5 thn bila SKPD tidak dipindai), Masa Berlaku 5 Thn (`FIVE_YEAR_EXPIRY`). |
| **SPPT PBB-P2** | Jatuh tempo tahunan 1 kali/tahun (UU No. 1/2022 HKPD & PP 35/2023). | NOP 18 digit, Tahun Pajak, Nama Wajib Pajak, Letak Objek Pajak, PBB Terhutang, Tanggal Penetapan (`NON_EXPIRY_DATE`), Tanggal Jatuh Tempo (`PBB_ANNUAL_DUE`). |
| **KTP-el *(Di Luar Cakupan)*** | Berlaku seumur hidup. | Terdeteksi via `detectLifetimeDocument()`, foto sementara langsung dihapus (*unlink*), dan sistem menampilkan pesan penolakan ramah tanpa jadwal reminder. |

---

## 2. Alur Pipeline Teknis

```text
Citra Masukan
  └─► [1. Prapemrosesan Sharp]
        auto-rotate EXIF -> resize lebar 2.400 px -> grayscale -> normalize -> sharpen -> border padding putih 30 px
        └─► [2. Tesseract OCR Lokal (ind+eng) Multi-PSM Bertingkat]
              Tahap 1: PSM.SPARSE_TEXT (11) -> bila belum memadai -> fallback PSM.SINGLE_BLOCK (6)
              (+ unlink file citra sementara di blok finally)
              └─► [3. Cek Dokumen Seumur Hidup (KTP-el / SEUMUR HIDUP)]
                    ├─ Ya  -> Tolak ramah (out_of_scope: true), 0 jadwal reminder
                    └─ Tidak -> [4. Klasifikasi Jenis & 4 Peran Tanggal (tau_c = 0.70)]
                                  └─► [5. Dual-Metric HIE (tau_s = 0.75) + Penurunan PKB STNK]
                                        └─► [6. Layar Tinjauan HITL + PII Masking sebelum simpan DB]
```

---

## 3. Rumus Matematis Utama (Sesuai Bab II Proposal Revisi)

1. **Klasifikasi 4 Peran Tanggal (Persamaan 1):**
   $$\text{Confidence} = \min(0{,}99;\; \alpha + \beta \times \text{TopScore} + \gamma \times (\text{TopScore} - \text{SecondScore}))$$
   - Empat kelas target: `PBB_ANNUAL_DUE`, `STNK_PKB_ANNUAL`, `FIVE_YEAR_EXPIRY`, dan `NON_EXPIRY_DATE`.
   - Jika $\text{Confidence} < \tau_c$ ($0{,}70$), sistem mengaktifkan flag *Human-in-the-Loop* agar pengguna mengonfirmasi atau memilih peran tanggal secara manual.

2. **Kemiripan Dual-Metric HIE (Persamaan 2–4):**
   $$\text{Similarity}_{\text{dual}}(a, b) = \max\left(\text{Similarity}_{\text{global}}(a, b),\; \max_{s \subseteq b,\; |s| = |a|} \left[1 - \frac{\text{lev}(a, s)}{|a|}\right]\right)$$
   - Ambang batas kemiripan $\tau_s = 0{,}75$ (untuk $|a| \ge 4$).
   - Dilengkapi normalisasi huruf mirip angka (`O->0`, `I/l->1`, `Z->2`, `S->5`, `G->6`, `B->8`), konteks lintas baris (*cross-line value lookup*), dan pola Regex dokumen.

3. **PII Masking & Penghapusan Citra:**
   - Foto sementara unggahan & hasil prapemrosesan Sharp langsung dihapus via `fs.unlink`.
   - Teks mentah disamarkan atribut sensitifnya (`redactSensitiveRawText`: NIK 16 digit, No. SIM, NOP 18 digit, alamat) sebelum disimpan ke `extraction_results.raw_text`.

---

## 4. Desain Dataset & Studi Ablasi (Bab III / IV)

- **Korpus Penelitian:** **150 dokumen contoh simulasi** ber-watermark `SPESIMEN RISET` (**50 SIM**, **50 STNK**, **50 SPPT PBB**) pada **4 variasi kondisi** (*Baik*, *Buram*, *Gelap/Redup*, *Miring*) = **600 citra utuh** di `/OCR/dataset`.
- **Source-Document Split (50% / 10% / 40%):** `75` dokumen latih (`300` citra), `15` dokumen validasi (`60` citra), dan `60` dokumen uji independen (`240` citra uji).
- **Studi Ablasi 3 Skema & Uji McNemar (`evaluate-bab4.ts`):**
  1. `BASELINE`: Pencocokan Regex eksak murni.
  2. `BASELINE_NORM`: Regex + normalisasi karakter mirip angka (`O->0`, `I->1`, `Z->2`, `S->5`, `G->6`, `B->8`).
  3. `HYBRID`: Metode lengkap *Dual-Metric* (*Levenshtein* + *Partial Substring Alignment*) + konteks lintas baris + normalisasi angka + Regex + klasifikasi peran tanggal + penurunan PKB tahunan STNK.
  - Dievaluasi dengan **Precision**, **Recall**, **F1-Score**, **Exact-Match Accuracy**, **Latency (ms)**, dan **Uji Statistik McNemar** ($\chi^2 > 3{,}841$, $p < 0{,}05$).
