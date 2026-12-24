# Rancangan Event Reminder Jarak Aktif <= 1 Tahun
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

## 1. Tujuan & Batasan Cakupan

Event Reminder merupakan penjadwalan notifikasi otomatis yang difokuskan pada rentang **jarak aktif maksimal satu tahun ($\le 365$ hari)** menuju jatuh tempo agar sejalan dengan siklus administrasi tiga dokumen target:
- **SIM** (Perpol No. 5/2021 — siklus 5 tahunan; dipantau aktif pada fase $\le 1$ tahun terakhir sebelum kedaluwarsa; terlambat 1 hari wajib ujian teori/praktik ulang).
- **STNK** (UU No. 22/2009 Pasal 70 & 74 — siklus ganda pengesahan **PKB 1 tahunan** dan ganti plat **TNKB 5 tahunan**; menunggak 2 tahun pasca-5 tahunan berisiko penghapusan registrasi permanen).
- **SPPT PBB-P2** (UU No. 1/2022 HKPD & PP No. 35/2023 — jatuh tempo **1 tahunan**; terlambat langsung terkena bunga denda 1% per bulan hingga 24 bulan).
- **KTP-el (Seumur Hidup):** Berada di luar cakupan pengingat (ditolak ramah di tahap OCR dan menghasilkan `0` pengingat).

---

## 2. Formula & Interval Pemicu Pengingat (Persamaan 5 & 6)

$$T_{\text{reminder}}(\text{H}-) = T_{\text{target}} - \Delta d_{\text{pra}}$$
$$T_{\text{reminder}}(\text{H}+) = T_{\text{target}} + \Delta d_{\text{pasca}}$$

1. **Pra-Jatuh Tempo ($\Delta d_{\text{pra}}$):** `H-30`, `H-14`, dan hitung mundur harian minggu terakhir `H-7`, `H-6`, `H-5`, `H-4`, `H-3`, `H-2`, `H-1` (`BEFORE_EXPIRY`, atau `ANNUAL_DUE` untuk PKB tahunan STNK).
2. **Tepat Hari Jatuh Tempo:** `Hari-H / H-0` (`ON_EXPIRY` / `ANNUAL_DUE`).
3. **Pasca-Kedaluwarsa ($\Delta d_{\text{pasca}}$):** peringatan harian `H+1` s.d. `H+7` dan mingguan (`H+14`, `H+21`, ..., hingga 52 minggu apabila dokumen belum diperbarui).

---

## 3. Siklus Transaksional Pembaruan & Pengujian Simulasi Tanggal

1. Saat pengguna mengonfirmasi/memperbarui tanggal jatuh tempo (`PUT /api/documents/:id`), backend dalam satu transaksi MySQL:
   - Mencatat perubahan ke `document_versions` (*audit trail*).
   - Menghapus jadwal `PENDING` lama agar tidak menyisakan notifikasi usang.
   - Menghitung dan menyisipkan ulang jadwal `reminders` terbaru.
2. Mendukung parameter simulasi pergeseran tanggal (`referenceDate` / *date-offset simulation*) dan penyaringan jangka aktif (`?within_days=365` pada `GET /api/reminders`) untuk menguji ketepatan pemicu pengingat `H-30` hingga `H+7`.
