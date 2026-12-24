# Data Dictionary
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

### 1. Informasi Database

| Atribut | Keterangan |
|---|---|
| **Nama database** | `dokumen_masa_berlaku` |
| **DBMS** | MySQL 8.0+ |
| **Tujuan** | Menyimpan identitas akun pengguna, data dokumen bermasa berlaku terkonfirmasi, hasil ekstraksi OCR tersamar & skor keyakinan peran tanggal, riwayat versi pembaruan, dan jadwal pengingat |
| **Jenis dokumen** | **SIM**, **STNK**, dan **PBB** (SPPT PBB-P2) |
| **Keamanan** | Akses data multi-user terisolasi per `user_id`, kata sandi bcrypt, foto sementara dihapus otomatis, dan *PII masking* pada `raw_text` |

---

## 2. Tabel `users`

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key akun pengguna (*Auto Increment*). |
| `name` | VARCHAR(150) | Ya | Nama lengkap pengguna. |
| `email` | VARCHAR(191) | Ya | Alamat email unik untuk login. |
| `password_hash` | VARCHAR(255) | Ya | Hash kata sandi (bcrypt). |
| `created_at` | TIMESTAMP | Ya | Waktu registrasi akun. |
| `updated_at` | TIMESTAMP | Ya | Waktu terakhir pembaruan akun. |

---

## 3. Tabel `documents`

Menyimpan data utama dokumen bermasa berlaku milik pengguna. Dokumen seumur hidup (seperti KTP-el) ditolak ramah di lapis OCR dan tidak disimpan ke tabel ini.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key dokumen. |
| `user_id` | BIGINT UNSIGNED | Ya | Foreign key ke `users.id` (ON DELETE CASCADE). |
| `document_type` | ENUM | Ya | Kategori dokumen bermasa berlaku: `SIM`, `STNK`, atau `PBB` (SPPT PBB-P2). |
| `document_number` | VARCHAR(100) | Tidak | Nomor identifikasi resmi (No. SIM, NRKB/Plat STNK, atau NOP 18 digit PBB). |
| `document_name` | VARCHAR(150) | Ya | Label dokumen tampilan (misal: *SIM C Motor*, *STNK Vario 160*, *SPPT PBB Rumah*). |
| `holder_name` | VARCHAR(150) | Tidak | Nama pemegang / pemilik kendaraan / wajib pajak. |
| `issue_date` | DATE | Tidak | Tanggal terbit atau tanggal penetapan/cetak (`NON_EXPIRY_DATE`). |
| `expiry_date` | DATE | Ya | Tanggal jatuh tempo utama (5 tahunan SIM/STNK atau tahunan SPPT PBB). |
| `annual_due_date` | DATE | Tidak | Tanggal jatuh tempo pajak tahunan PKB (khusus siklus ganda STNK). |
| `notes` | TEXT | Tidak | Catatan tambahan pengguna (alamat/letak objek pajak, Satpas/Samsat, nominal PBB). |
| `status` | ENUM | Ya | Status masa berlaku: `ACTIVE` ($> 30$ hari), `EXPIRING` ($\le 30$ hari), atau `EXPIRED` ($< 0$ hari). |
| `created_at` | TIMESTAMP | Ya | Waktu pencatatan awal. |
| `updated_at` | TIMESTAMP | Ya | Waktu terakhir pembaruan. |

---

## 4. Tabel `extraction_results`

Menyimpan hasil ekstraksi teks OCR yang telah disamarkan (*PII masked*), entitas terstruktur Dual-Metric HIE, dan skor keyakinan klasifikasi peran tanggal.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key hasil ekstraksi. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key ke `documents.id` (ON DELETE CASCADE). |
| `raw_text` | LONGTEXT | Tidak | Teks keluaran OCR yang sudah disamarkan nomor identitas & alamatnya (*PII masking*). |
| `extracted_data` | JSON | Tidak | Objek entitas terstruktur hasil Dual-Metric HIE. |
| `extraction_method` | VARCHAR(100) | Tidak | Skema/metode ekstraksi (misal: `OCR+HYBRID_IE`, `BASELINE_NORM`, `BASELINE`). |
| `date_role_confidence` | DECIMAL(5,2) | Tidak | Skor keyakinan klasifikasi peran tanggal ($0.00$ s.d. $0.99$, ambang $\tau_c = 0.70$). |
| `is_confirmed` | BOOLEAN | Ya | Penanda apakah pengguna telah meninjau dan mengonfirmasi (*Human-in-the-Loop*). |
| `created_at` | TIMESTAMP | Ya | Waktu pencatatan. |

---

## 5. Tabel `document_versions`

Audit trail pencatatan riwayat pembaruan/perpanjangan dokumen.

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key riwayat versi. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key ke `documents.id` (ON DELETE CASCADE). |
| `previous_document_number` | VARCHAR(100) | Tidak | Nomor dokumen sebelum diperbarui. |
| `previous_expiry_date` | DATE | Tidak | Tanggal jatuh tempo sebelum diperbarui. |
| `new_document_number` | VARCHAR(100) | Tidak | Nomor dokumen setelah pembaruan. |
| `new_expiry_date` | DATE | Tidak | Tanggal jatuh tempo baru setelah perpanjangan. |
| `change_notes` | TEXT | Tidak | Keterangan perubahan (termasuk pembaruan PKB tahunan STNK). |
| `changed_at` | TIMESTAMP | Ya | Waktu pencatatan perubahan. |

---

## 6. Tabel `reminders`

Jadwal pengingat otomatis berjarak aktif maksimal 1 tahun ($\le 365$ hari).

| Kolom | Tipe Data | Wajib | Keterangan |
|---|---|---|---|
| `id` | BIGINT UNSIGNED | Ya | Primary key pengingat. |
| `document_id` | BIGINT UNSIGNED | Ya | Foreign key ke `documents.id` (ON DELETE CASCADE). |
| `reminder_date` | DATE | Ya | Tanggal pemicu pengingat. |
| `reminder_type` | ENUM | Ya | `BEFORE_EXPIRY` (H-30, H-14, H-7..H-1), `ON_EXPIRY` (Hari-H), `AFTER_EXPIRY` (H+1..H+7 & mingguan), atau `ANNUAL_DUE` (PKB tahunan STNK). |
| `status` | ENUM | Ya | `PENDING`, `SENT`, atau `CANCELLED`. |
| `created_at` | TIMESTAMP | Ya | Waktu pembuatan jadwal. |
