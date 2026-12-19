# Rancangan Event Reminder
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

## 1. Tujuan

Event Reminder merupakan mekanisme pengingat otomatis berdasarkan tanggal kedaluwarsa dokumen. Fitur ini membantu pengguna mengetahui dokumen yang mendekati masa kedaluwarsa sehingga persiapan perpanjangan dapat dilakukan lebih awal tanpa terkena denda atau pembatalan dokumen.

Sistem **PindaiMasa** mendukung pengelolaan jadwal pengingat untuk dokumen resmi yang memiliki masa berlaku (**SIM dan STNK**), sedangkan dokumen seumur hidup (**KTP-el**) tidak memerlukan jadwal pengingat tahunan.

---

## 2. Aturan Penjadwalan Spesifik per Jenis Dokumen

Setiap jenis dokumen memiliki regulasi dan konsekuensi keterlambatan yang berbeda di Indonesia, sehingga jadwal pengingat disesuaikan secara khusus:

### 2.1 Dokumen SIM (Surat Izin Mengemudi)
- **Karakteristik:** Masa berlaku 5 tahun. Regulasi Korlantas Polri menyatakan jika terlambat 1 hari saja, SIM dinyatakan mati dan wajib membuat SIM baru melalui ujian ulang teori & praktik.
- **Siklus Pengingat:**
  1. **Fase Peringatan Awal (`BEFORE_EXPIRY`):**
     - **H-30 Hari:** Pemberitahuan awal untuk mempersiapkan tes kesehatan (e-Rikkes) dan psikologi.
     - **H-14 Hari:** Rekomendasi waktu terbaik melakukan perpanjangan di Satpas / SIM Keliling.
  2. **Fase Kritis Countdown Harian (`BEFORE_EXPIRY`):**
     - **H-7 s/d H-1 Hari:** Peringatan intensif setiap hari (H-7, H-6, H-5, H-4, H-3, H-2, H-1) agar pengguna tidak melewatkan batas waktu.
  3. **Hari-H / H-0 (`ON_EXPIRY`):** Peringatan hari terakhir masa berlaku SIM.
  4. **Fase Pasca-Kedaluwarsa / Keterlambatan (H+) (`AFTER_EXPIRY`):**
     - **H+1 s/d H+7 Hari:** Pengingat darurat harian bahwa SIM telah kedaluwarsa dan berstatus nonaktif.
     - **H+14 s/d H+364 Hari:** Pengingat berkala mingguan (hingga 52 minggu) sebagai penanda dokumen wajib dibuat baru.

### 2.2 Dokumen STNK (Surat Tanda Nomor Kendaraan)
- **Karakteristik:** Memiliki 2 jenis masa berlaku:
  1. *Pajak Tahunan (PKB):* Jatuh tempo setiap tahun (denda akumulatif SWDKLLJ & PKB jika terlambat).
  2. *STNK / Ganti Plat:* Jatuh tempo setiap 5 tahun sekali (perlu cek fisik kendaraan di Samsat).
- **Siklus Pengingat Pajak Tahunan PKB (`ANNUAL_DUE`):**
  - **H-30 Hari & H-14 Hari:** Pemberitahuan persiapan dana PKB dan SWDKLLJ (bisa bayar via aplikasi SIGNAL).
  - **H-7 s/d H-1 Hari:** Peringatan harian batas akhir sebelum terkena denda keterlambatan.
  - **Hari-H / H-0:** Tanggal jatuh tempo penetapan pajak tahunan.
- **Siklus Pengingat Ganti Plat STNK 5 Tahun:**
  - Mengikuti pola H-30, H-14, countdown harian H-7 s/d H-1 (`BEFORE_EXPIRY`), Hari-H (`ON_EXPIRY`), serta pengingat keterlambatan H+1 s/d H+7 dan mingguan (`AFTER_EXPIRY`).

### 2.3 Dokumen KTP-el (Kartu Tanda Penduduk Elektronik)
- **Karakteristik:** Berdasarkan UU No. 24 Tahun 2013, KTP-el berlaku **Seumur Hidup** (*Lifetime*).
- **Aturan Sistem:** Sistem mencatat data identitas KTP-el, namun **tidak membuat jadwal reminder** (`reminders`) karena tidak memiliki masa kedaluwarsa.

---

## 3. Rumus dan Formula Tanggal Pengingat

$$\text{Tanggal Pengingat Pra-Kedaluwarsa} = \text{Tanggal Kedaluwarsa} - \text{Interval Hari}$$
$$\text{Tanggal Pengingat Pasca-Kedaluwarsa (H+)} = \text{Tanggal Kedaluwarsa} + \text{Interval Hari}$$

Contoh untuk SIM yang kedaluwarsa pada **16 Juni 2028**:
1. **Peringatan Awal:**
   - H-30 Hari $\rightarrow$ 17 Mei 2028 (`BEFORE_EXPIRY`)
   - H-14 Hari $\rightarrow$ 2 Juni 2028 (`BEFORE_EXPIRY`)
2. **Countdown Harian Minggu Terakhir:**
   - H-7 Hari $\rightarrow$ 9 Juni 2028 (`BEFORE_EXPIRY`)
   - H-6 Hari $\rightarrow$ 10 Juni 2028 (`BEFORE_EXPIRY`)
   - H-5 Hari $\rightarrow$ 11 Juni 2028 (`BEFORE_EXPIRY`)
   - H-4 Hari $\rightarrow$ 12 Juni 2028 (`BEFORE_EXPIRY`)
   - H-3 Hari $\rightarrow$ 13 Juni 2028 (`BEFORE_EXPIRY`)
   - H-2 Hari $\rightarrow$ 14 Juni 2028 (`BEFORE_EXPIRY`)
   - H-1 Hari $\rightarrow$ 15 Juni 2028 (`BEFORE_EXPIRY`)
3. **Hari-H:**
   - H-0 $\rightarrow$ 16 Juni 2028 (`ON_EXPIRY`)
4. **Pasca-Kedaluwarsa (H+):**
   - H+1 Hari $\rightarrow$ 17 Juni 2028 (`AFTER_EXPIRY`)
   - H+2 Hari $\rightarrow$ 18 Juni 2028 (`AFTER_EXPIRY`)
   - ... hingga H+7 Hari $\rightarrow$ 23 Juni 2028 (`AFTER_EXPIRY`)
   - H+14 Hari, H+21 Hari ... s/d 52 minggu (`AFTER_EXPIRY`)

---

## 4. Mekanisme Sinkronisasi Transaksional Basis Data

1. **Pencegahan Jadwal Lewat Waktu:**
   Jika saat dokumen ditambahkan tanggal pengingat tertentu sudah terlewati, jadwal tersebut tidak dibuat sebagai pengingat mendatang (atau ditandai status `SENT`).
2. **Siklus Pembaruan Dokumen (Renewal):**
   Ketika pengguna memperpanjang dokumen dan memperbarui tanggal kedaluwarsa baru di aplikasi:
   - Sistem membuka transaksi MySQL (`START TRANSACTION`).
   - Jadwal lama yang masih berstatus `PENDING` dihapus (`DELETE FROM reminders WHERE document_id = ? AND status = 'PENDING'`).
   - Jadwal baru dihitung berdasarkan tanggal kedaluwarsa baru dan disimpan ke tabel `reminders`.
   - Perubahan nomor dan tanggal lama vs baru dicatat ke tabel `document_versions`.
   - Transaksi di-commit (`COMMIT`).
3. **Pemberitahuan ke Perangkat:**
   Layanan background scheduler pada Android memeriksa pengingat jatuh tempo harian dan memunculkan notifikasi lokal ke perangkat pengguna. Setelah berhasil ditampilkan, status jadwal diubah menjadi `SENT`.
