# Data Dictionary
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

### 1. Informasi Database

| Atribut | Keterangan |
|---|---|
| **Nama database** | `dokumen_masa_berlaku` |
| **DBMS** | MySQL 8.0+ |
| **Tujuan** | Menyimpan identitas akun pengguna, data dokumen terkonfirmasi, hasil ekstraksi OCR/HIE, riwayat versi pembaruan, dan jadwal pengingat masa berlaku |
| **Jenis dokumen** | KTP-el, SIM, dan STNK |
| **Keamanan** | Akses data multi-user terisolasi berdasarkan `user_id`, kata sandi di-hash menggunakan bcrypt |

---

## 2. Tabel `users`

Tabel ini menyimpan data akun pengguna aplikasi untuk keperluan autentikasi (registrasi, login) serta kontrol kepemilikan data dokumen.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key akun pengguna; dibuat otomatis (Auto Increment). |
| `name` | VARCHAR(150) | Ya | Nama lengkap pengguna. |
| `email` | VARCHAR(191) | Ya | Alamat email unik untuk identitas login; memiliki indeks unik. |
| `password_hash` | VARCHAR(255) | Ya | Hash kata sandi pengguna (dihasilkan melalui bcrypt/argon2). |
| `created_at` | TIMESTAMP | Ya | Waktu akun pertama kali terdaftar. |
| `updated_at` | TIMESTAMP | Ya | Waktu terakhir informasi akun diperbarui. |

---

## 3. Tabel `documents`

Tabel ini menyimpan data utama dokumen identitas yang dimiliki pengguna. Setiap baris terikat secara wajib pada `user_id`.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key dokumen; dibuat otomatis. |
| `user_id` | BIGINT UNSIGNED | Ya | Foreign key mengacu ke `users.id` (ON DELETE CASCADE). Menjamin dokumen hanya dapat diakses oleh pemiliknya. |
| `document_type` | ENUM | Ya | Kategori dokumen resmi: `KTP`, `SIM`, atau `STNK`. |
| `document_number` | VARCHAR(100) | Tidak | Nomor resmi fisik dokumen (NIK, No SIM, No Registrasi/Plat STNK). |
| `document_name` | VARCHAR(150) | Ya | Label dokumen yang mudah dikenali pengguna (contoh: *KTP Pribadi*, *SIM C Motor*). |
| `holder_name` | VARCHAR(150) | Tidak | Nama pemilik sesuai dokumen fisik. |
| `issue_date` | DATE | Tidak | Tanggal penerbitan dokumen. |
| `expiry_date` | DATE | Tidak | Tanggal berakhir masa berlaku (5 tahunan SIM/STNK). Bernilai `NULL` khusus untuk KTP-el (berlaku seumur hidup). |
| `annual_due_date` | DATE | Tidak | Tanggal jatuh tempo kewajiban pajak tahunan (khusus PKB 1 tahunan STNK). |
| `notes` | TEXT | Tidak | Catatan tambahan pengguna (lokasi kantor, catatan perpanjangan). |
| `status` | ENUM | Ya | Status dokumen: `ACTIVE`, `EXPIRING` ($\le$ 30 hari), atau `EXPIRED`. |
| `created_at` | TIMESTAMP | Ya | Waktu dokumen pertama kali disimpan. |
| `updated_at` | TIMESTAMP | Ya | Waktu terakhir dokumen diperbarui. |

### Aturan Status Masa Berlaku
- `ACTIVE`: Dokumen masih dalam masa berlaku aman ($> 30$ hari) atau KTP-el seumur hidup.
- `EXPIRING`: Dokumen mendekati masa kedaluwarsa ($\le 30$ hari ke depan).
- `EXPIRED`: Tanggal masa berlaku telah terlewati ($< 0$ hari).

---

## 4. Tabel `extraction_results`

Menyimpan catatan hasil pemrosesan citra, klasifikasi jenis dokumen, teks OCR mentah, dan data terstruktur HIE. Citra asli langsung dihapus setelah OCR selesai dieksekusi demi privasi pengguna.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key catatan hasil ekstraksi. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key mengacu ke `documents.id` (ON DELETE CASCADE). |
| `raw_text` | LONGTEXT | Tidak | Teks mentah keluaran OCR sebelum diparsing oleh HIE. |
| `extracted_data` | JSON | Tidak | Objek data terstruktur hasil HIE (nomor, nama, tanggal, dll.). |
| `extraction_method` | VARCHAR(100) | Tidak | Versi pipeline ekstraksi (misal: `OCR+HYBRID_IE`). |
| `confidence_score` | DECIMAL(5,4) | Tidak | Nilai keyakinan model klasifikasi/ekstraksi ($0.0000$ sampai $1.0000$). |
| `is_confirmed` | BOOLEAN | Ya | Indikator apakah hasil ekstraksi telah diverifikasi dan disetujui pengguna (`TRUE`/`FALSE`). |
| `created_at` | TIMESTAMP | Ya | Waktu catatan ekstraksi disimpan. |

---

## 5. Tabel `document_versions`

Audit trail untuk mencatat riwayat pembaruan dokumen, khususnya saat dokumen diperpanjang atau nomor dokumennya diperbarui.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key riwayat versi. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key mengacu ke `documents.id` (ON DELETE CASCADE). |
| `previous_document_number` | VARCHAR(100) | Tidak | Nomor dokumen sebelum perpanjangan/pembaruan. |
| `previous_expiry_date` | DATE | Tidak | Tanggal kedaluwarsa sebelum diperbarui (`NULL` untuk KTP-el). |
| `new_document_number` | VARCHAR(100) | Tidak | Nomor dokumen baru setelah pembaruan. |
| `new_expiry_date` | DATE | Tidak | Tanggal kedaluwarsa baru setelah perpanjangan (`NULL` untuk KTP-el seumur hidup). |
| `change_notes` | TEXT | Tidak | Catatan keterangan alasan perubahan. |
| `changed_at` | TIMESTAMP | Ya | Waktu pencatatan riwayat pembaruan. |

---

## 6. Tabel `reminders`

Menyimpan jadwal pengingat berbasis tanggal kedaluwarsa dokumen yang dihitung secara otomatis.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key pengingat. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key mengacu ke `documents.id` (ON DELETE CASCADE). |
| `reminder_date` | DATE | Ya | Tanggal pemicu pengingat ke perangkat pengguna. |
| `reminder_type` | ENUM | Ya | Jenis pengingat: `BEFORE_EXPIRY` (sebelum kedaluwarsa), `ON_EXPIRY` (hari kedaluwarsa), `AFTER_EXPIRY` (pasca-kedaluwarsa/H+), atau `ANNUAL_DUE` (kewajiban tahunan PKB STNK). |
| `status` | ENUM | Ya | Status pengingat: `PENDING` (menunggu), `SENT` (sudah dikirimkan), atau `CANCELLED` (dibatalkan). |
| `created_at` | TIMESTAMP | Ya | Waktu jadwal dibuat. |
