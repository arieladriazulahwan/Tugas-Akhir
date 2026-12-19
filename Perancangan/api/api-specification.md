# API Specification
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

## 1. Informasi Umum

| Atribut | Keterangan |
|---|---|
| **Nama API** | PindaiMasa — Document Expiration Management API |
| **Arsitektur** | RESTful API |
| **Backend Runtime** | Node.js (Express.js + TypeScript) |
| **Database** | MySQL 8.0+ |
| **Format Pertukaran Data** | JSON (`application/json`) dan `multipart/form-data` untuk upload |
| **Mekanisme Keamanan** | JSON Web Token (JWT) pada header `Authorization: Bearer <token>` |
| **Cakupan Dokumen** | KTP-el, SIM, dan STNK |
| **Base URL Lokal** | `http://localhost:4000/api` |
| **Akses Fisik Android** | `http://<IP_KOMPUTER_LOKAL>:4000/api` (contoh: `http://192.168.1.10:4000/api`) |

---

## 2. Standar Response & Status Code

### 2.1 Format Response Berhasil
```json
{
  "success": true,
  "message": "Operasi berhasil dijalankan.",
  "data": {}
}
```

### 2.2 Format Response Gagal
```json
{
  "success": false,
  "message": "Pesan deskripsi kesalahan.",
  "errors": {}
}
```

### 2.3 Kode Status HTTP yang Digunakan
| Kode Status | Arti | Skenario Penggunaan |
|---|---|---|
| `200 OK` | Berhasil | Mengambil data, memperbarui data, atau hasil OCR |
| `201 Created` | Data Dibuat | Registrasi user baru atau penambahan dokumen baru |
| `400 Bad Request` | Input Tidak Valid | Validasi field gagal atau file tidak sesuai |
| `401 Unauthorized` | Belum Login | Token JWT tidak disertakan atau telah kedaluwarsa |
| `403 Forbidden` | Akses Ditolak | Pengguna mencoba mengakses dokumen milik pengguna lain |
| `404 Not Found` | Tidak Ditemukan | ID dokumen tidak ditemukan dalam basis data |
| `500 Server Error` | Kesalahan Server | Kegagalan query database atau crash internal |

---

## 3. Endpoint Autentikasi Pengguna (`/api/auth`)

### 3.1 Registrasi Akun Baru
- **Method:** `POST`
- **Endpoint:** `/api/auth/register`
- **Autentikasi:** Publik

#### Request Body
```json
{
  "name": "Budi Santoso",
  "email": "budi@example.com",
  "password": "Password123!"
}
```

#### Response Berhasil (`201 Created`)
```json
{
  "success": true,
  "message": "Registrasi akun berhasil.",
  "data": {
    "user": {
      "id": 1,
      "name": "Budi Santoso",
      "email": "budi@example.com"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

---

### 3.2 Login Akun
- **Method:** `POST`
- **Endpoint:** `/api/auth/login`
- **Autentikasi:** Publik

#### Request Body
```json
{
  "email": "budi@example.com",
  "password": "Password123!"
}
```

#### Response Berhasil (`200 OK`)
```json
{
  "success": true,
  "message": "Login berhasil.",
  "data": {
    "user": {
      "id": 1,
      "name": "Budi Santoso",
      "email": "budi@example.com"
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

---

### 3.3 Profil Pengguna yang Sedang Login
- **Method:** `GET`
- **Endpoint:** `/api/auth/me`
- **Header:** `Authorization: Bearer <token>`

#### Response Berhasil (`200 OK`)
```json
{
  "success": true,
  "data": {
    "id": 1,
    "name": "Budi Santoso",
    "email": "budi@example.com",
    "created_at": "2026-10-15T10:00:00.000Z"
  }
}
```

---

## 4. Endpoint Pengelolaan Dokumen (`/api/documents`)

Semua endpoint dokumen wajib menyertakan token JWT. Data yang dikembalikan **hanya milik akun yang sedang login** (`WHERE user_id = req.user.id`).

### 4.1 Mengambil Daftar Dokumen
- **Method:** `GET`
- **Endpoint:** `/api/documents`
- **Header:** `Authorization: Bearer <token>`

#### Response Berhasil (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "user_id": 1,
      "document_type": "SIM",
      "document_number": "3242-7707-000031",
      "document_name": "SIM C Motor",
      "holder_name": "Budi Santoso",
      "issue_date": "2023-06-16",
      "expiry_date": "2028-06-16",
      "notes": "SIM C Bandung",
      "status": "ACTIVE",
      "created_at": "2026-10-15T10:00:00.000Z",
      "updated_at": "2026-10-15T10:00:00.000Z"
    }
  ]
}
```

---

### 4.2 Mengambil Detail Dokumen
- **Method:** `GET`
- **Endpoint:** `/api/documents/:id`
- **Header:** `Authorization: Bearer <token>`

Mengembalikan data satu dokumen beserta riwayat versi pembaruan (`versions`) dan jadwal pengingat terkait (`reminders`) jika ID tersebut milik pengguna yang login. Jika milik pengguna lain, sistem mengembalikan `404 Not Found`.

---

### 4.3 Menambahkan Dokumen Baru (Input Manual)
- **Method:** `POST`
- **Endpoint:** `/api/documents`
- **Header:** `Authorization: Bearer <token>`

#### Request Body
```json
{
  "document_type": "STNK",
  "document_number": "D 1234 ABC",
  "document_name": "STNK Motor Vario",
  "holder_name": "Budi Santoso",
  "issue_date": "2022-11-05",
  "expiry_date": "2027-11-05",
  "annual_due_date": "2024-11-05",
  "notes": "Pajak tahunan Samsat Bandung"
}
```
*Catatan:* Untuk dokumen jenis `KTP`, field `expiry_date` bernilai `null` karena KTP-el berlaku seumur hidup. Field `annual_due_date` hanya digunakan pada dokumen jenis `STNK` untuk tanggal jatuh tempo Pajak Tahunan PKB.

#### Response Berhasil (`201 Created`)
Menyimpan dokumen dan secara otomatis memicu pembuatan jadwal Event Reminder berjenjang (pra-kedaluwarsa, countdown harian H-7 s/d H-1, Hari-H, dan pasca-kedaluwarsa H+) pada tabel `reminders`.

---

### 4.4 Memperbarui Dokumen (Perpanjangan / Edit)
- **Method:** `PUT`
- **Endpoint:** `/api/documents/:id`
- **Header:** `Authorization: Bearer <token>`

Jika `document_number` atau `expiry_date` mengalami perubahan:
1. Data perubahan lama vs baru otomatis dicatat ke tabel `document_versions`.
2. Jadwal reminder lama berstatus `PENDING` dihapus.
3. Jadwal reminder baru dihitung ulang secara otomatis.

---

### 4.5 Menghapus Dokumen
- **Method:** `DELETE`
- **Endpoint:** `/api/documents/:id`
- **Header:** `Authorization: Bearer <token>`

Menghapus dokumen beserta jadwal reminder dan riwayat versinya secara berantai (*CASCADE*).

---

## 5. Endpoint Jadwal Pengingat (`/api/reminders`)

### 5.1 Mengambil Jadwal Pengingat Pengguna
- **Method:** `GET`
- **Endpoint:** `/api/reminders`
- **Header:** `Authorization: Bearer <token>`

Mengambil daftar jadwal pengingat untuk semua dokumen milik pengguna yang sedang login.

#### Response Berhasil (`200 OK`)
```json
{
  "success": true,
  "data": [
    {
      "id": 1,
      "document_id": 2,
      "document_name": "SIM C Motor",
      "document_type": "SIM",
      "expiry_date": "2028-06-16",
      "reminder_date": "2028-05-17",
      "reminder_type": "BEFORE_EXPIRY",
      "status": "PENDING"
    }
  ]
}
```

*Catatan Field `reminder_type`:*
- `BEFORE_EXPIRY`: Pengingat pra-kedaluwarsa (H-30, H-14, serta countdown harian H-7 s/d H-1).
- `ON_EXPIRY`: Pengingat tepat pada hari jatuh tempo (Hari-H / H-0).
- `AFTER_EXPIRY`: Pengingat pasca-kedaluwarsa / dokumen mati (H+1 s/d H+7 harian, serta mingguan hingga 52 minggu).
- `ANNUAL_DUE`: Pengingat kewajiban administrasi tahunan (Pajak PKB & SWDKLLJ STNK).

### 5.2 Memperbarui Status Pengingat
- **Method:** `PATCH`
- **Endpoint:** `/api/reminders/:id/status`
- **Header:** `Authorization: Bearer <token>`
- **Request Body:** `{ "status": "SENT" | "PENDING" | "CANCELLED" }`

Digunakan perangkat mobile untuk menandai jadwal pengingat yang telah dipicu ke sistem notifikasi lokal.

### 5.3 Sinkronisasi Pengingat Jatuh Tempo
- **Method:** `POST`
- **Endpoint:** `/api/reminders/mark-due`
- **Header:** `Authorization: Bearer <token>`

Menandai seluruh jadwal `PENDING` milik pengguna yang telah melewati atau tepat pada tanggal hari ini (`<= CURDATE()`) menjadi `SENT`.

---

## 6. Endpoint OCR, Klasifikasi, dan Ekstraksi (`/api/ocr`)

### 6.1 Memproses Gambar Dokumen (Klasifikasi Otomatis & OCR)
- **Method:** `POST`
- **Endpoint:** `/api/ocr`
- **Header:** `Authorization: Bearer <token>`
- **Content-Type:** `multipart/form-data`
- **Form Field:** `image` (File citra: JPG, PNG, WebP $\le$ 5MB)

#### Alur Pemrosesan:
1. Validasi tipe dan batas ukuran citra.
2. Preprocessing citra menggunakan library `sharp` (grayscale, rotate, resize, sharpen).
3. Pengenalan teks menggunakan OCR Tesseract.js (`ind+eng`).
4. Prediksi jenis dokumen (**KTP**, **SIM**, **STNK**) menggunakan pembobotan fitur teks & pola struktural OCR.
5. Ekstraksi informasi HIE (Regular Expression + Levenshtein Distance $\ge 0.75$) sesuai jenis dokumen terklasifikasi (mendukung parameter opsional `extraction_mode: "HYBRID" | "BASELINE"`).
6. Penghapusan file gambar sementara dari disk (*unlink*).

#### Response Berhasil (`200 OK`)
```json
{
  "success": true,
  "message": "Dokumen berhasil diklasifikasikan dan diekstraksi.",
  "data": {
    "originalName": "foto_sim.jpg",
    "classification": {
      "predicted_type": "SIM",
      "confidence_score": 0.94,
      "needs_manual_selection": false
    },
    "extractedText": "SURAT IZIN MENGEMUDI C\n3242-7707-000031...",
    "extractedData": {
      "documentType": "SIM",
      "licenseClass": "C",
      "licenseNumber": "3242-7707-000031",
      "fullName": "BUDI SANTOSO",
      "placeOfBirth": "BANDUNG",
      "dateOfBirth": "1988-08-15",
      "gender": "Laki-laki",
      "address": "JL. SUKASARI NO. 12",
      "occupation": "PEGAWAI SWASTA",
      "expiryDate": "2028-06-16",
      "warnings": []
    }
  }
}
```

*Catatan:* Jika `confidence_score` berada di bawah ambang batas (misal $< 0.70$), field `needs_manual_selection` bernilai `true`, dan aplikasi mobile akan meminta pengguna memilih jenis dokumen secara manual.

---

### 6.2 Konfirmasi Hasil Ekstraksi dan Simpan
- **Method:** `POST`
- **Endpoint:** `/api/documents/confirm-ocr`
- **Header:** `Authorization: Bearer <token>`

Menyimpan data dokumen yang telah diverifikasi/dikoreksi oleh pengguna ke tabel `documents`, serta mencatat metadata teks ekstraksi (tersamarkan untuk PII), `extraction_method`, dan `confidence_score` ke tabel `extraction_results`.
