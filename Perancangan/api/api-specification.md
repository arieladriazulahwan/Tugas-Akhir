# API Specification
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

## 1. Informasi Umum

| Atribut | Keterangan |
|---|---|
| **Nama API** | PindaiMasa — Document Expiration Management API |
| **Arsitektur** | RESTful API (Express.js + TypeScript + MySQL 8.0+) |
| **Keamanan** | JWT (`Authorization: Bearer <token>`), *unlink* foto sementara pasca-OCR, *PII masking* |
| **Cakupan Dokumen** | **SIM**, **STNK**, dan **PBB** (SPPT PBB-P2); penolakan ramah untuk KTP-el Seumur Hidup |
| **Base URL Lokal** | `http://localhost:4000/api` (Emulator Android: `http://10.0.2.2:4000/api`) |

---

## 2. Standar Response & Kode Status

- Sukses: `{ "success": true, "message": "...", "data": {} }`
- Gagal: `{ "success": false, "message": "...", "errors": {} }`
- Kode status: `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `404 Not Found`, `500 Server Error`.

---

## 3. Endpoint Autentikasi (`/api/auth`)

- `POST /api/auth/register` — Daftar akun baru (`name`, `email`, `password`).
- `POST /api/auth/login` — Masuk dan menerima JWT Token + profil `user`.
- `GET /api/auth/me` — Mengambil profil pengguna yang sedang login (memerlukan JWT).

---

## 4. Endpoint Pengelolaan Dokumen (`/api/documents`)

Seluruh endpoint terisolasi per `user_id` (`WHERE user_id = req.user.id`).

- `GET /api/documents` — Daftar dokumen (`SIM`, `STNK`, `PBB`) terurut berdasarkan jatuh tempo terdekat (memperhitungkan `LEAST(expiry_date, annual_due_date)`).
- `GET /api/documents/:id` — Detail dokumen beserta `versions` (*audit trail*) dan `reminders` (mengembalikan `404` bila milik pengguna lain).
- `POST /api/documents` — Tambah dokumen manual (`document_type: "SIM" | "STNK" | "PBB"`, `expiry_date` wajib `YYYY-MM-DD`, `annual_due_date` opsional khusus `STNK`). Permintaan dengan `document_type: "KTP"` ditolak (`400 Bad Request`).
- `POST /api/documents/confirm-ocr` — Simpan dokumen terkonfirmasi (*Human-in-the-Loop*) beserta hasil ekstraksi ke `extraction_results` dengan penyamaran identitas (*PII masking*) pada `raw_text` dan kolom `date_role_confidence`.
- `PUT /api/documents/:id` — Perbarui dokumen/perpanjangan masa berlaku, otomatis mencatat `document_versions` dan menyinkronkan ulang `reminders`.
- `DELETE /api/documents/:id` — Hapus dokumen, riwayat versi, dan pengingat terkait secara *cascade*.

---

## 5. Endpoint Jadwal Pengingat (`/api/reminders`)

- `GET /api/reminders` — Daftar pengingat pengguna. Mendukung filter opsional `?status=PENDING|SENT|CANCELLED`, `?document_id=<id>`, dan `?within_days=365` (jangka aktif $\le 1$ tahun).
- `PATCH /api/reminders/:id/status` — Memperbarui status pengingat (`PENDING` | `SENT` | `CANCELLED`).
- `POST /api/reminders/mark-due` — Menandai pengingat jatuh tempo (`reminder_date <= CURDATE()`) menjadi `SENT`.

---

## 6. Endpoint OCR, Penolakan Dokumen Seumur Hidup & Dual-Metric HIE (`/api/ocr`)

- **Method & Header:** `POST /api/ocr` · `Authorization: Bearer <token>` · `Content-Type: multipart/form-data` (`image` maks. 5MB; opsional `document_type: SIM|STNK|PBB`, `extraction_mode: HYBRID|BASELINE_NORM|BASELINE`).
- **Alur Pemrosesan Backend:**
  1. Prapemrosesan citra **Sharp**: `rotate()` EXIF auto-orient $\rightarrow$ `resize(width: 2400)` $\rightarrow$ `grayscale()` $\rightarrow$ `normalize()` $\rightarrow$ `sharpen()` $\rightarrow$ **`extend` bingkai tepi putih 30 piksel**.
  2. Pembacaan **Tesseract OCR** (`ind+eng`) dengan mode tata letak bertingkat (**multi-PSM**: tahap 1 `SPARSE_TEXT`, beralih otomatis ke `SINGLE_BLOCK` bila belum memadai).
  3. **Deteksi KTP-el / Seumur Hidup:** Jika terdeteksi penanda seumur hidup (di luar cakupan pengingat), foto sementara langsung dihapus (`unlink`) dan mengembalikan respons ramah:
     ```json
     {
       "success": true,
       "out_of_scope": true,
       "message": "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat masa berlaku rutin PindaiMasa...",
       "data": {
         "rejected_reason": "LIFETIME_DOCUMENT",
         "detected_lifetime_type": "KTP_SEUMUR_HIDUP",
         "effective_type": null,
         "extractedData": null
       }
     }
     ```
  4. **Klasifikasi Dokumen & 4 Peran Tanggal** ($\tau_c = 0.70$, Persamaan 1) untuk `SIM`, `STNK`, `PBB`.
  5. **Dual-Metric Hybrid Information Extraction** (Persamaan 2–4, $\tau_s = 0.75$) + konteks lintas baris + perbaikan huruf mirip angka + penurunan otomatis PKB tahunan STNK.
  6. **Penghapusan Otomatis Foto Sementara** di blok `finally` (`fs.unlink`).
