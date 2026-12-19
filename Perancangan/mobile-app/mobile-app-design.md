# Mobile App Design
## Aplikasi Pengelolaan Dokumen dan Masa Berlaku

## 1. Tujuan

Dokumen ini menjelaskan rancangan antarmuka, navigasi, dan alur interaksi aplikasi mobile Android **PindaiMasa** untuk mengelola 3 jenis dokumen resmi (**KTP-el, SIM, dan STNK**) menggunakan autentikasi akun, klasifikasi teks otomatis, OCR Tesseract, Hybrid Information Extraction (HIE), dan Event Reminder.

---

## 2. Platform dan Teknologi

| Komponen | Spesifikasi Terpilih |
|---|---|
| **Platform Target** | Android |
| **Framework Mobile** | React Native (Expo / Bare CLI) + TypeScript |
| **Penyimpanan Token Sesi** | SecureStore / EncryptedSharedPreferences (bukan AsyncStorage biasa) |
| **Penanganan Kamera & Galeri** | `expo-camera` / `react-native-image-picker` |
| **Komunikasi Jaringan** | Axios / Fetch API ke Express Backend via HTTPS/HTTP |
| **Notifikasi Perangkat** | Android Local Notification / WorkManager / AlarmManager |

---

## 3. Struktur Navigasi & Alur Pengguna

```text
PindaiMasa Mobile App
├── 1. Layar Autentikasi
│   ├── Login Akun (Email & Password)
│   └── Registrasi Akun Baru
│
├── 2. Layar Utama (Bottom Tab Navigation)
│   ├── [Tab 1] Beranda (Dashboard)
│   │   ├── Ringkasan Metrik (Total, Aktif, Segera Habis, Expired)
│   │   ├── Kartu Dokumen Kritis Mendekati Jatuh Tempo
│   │   └── Akses Cepat Tombol Pindai & Input Manual
│   │
│   ├── [Tab 2] Dokumen
│   │   ├── Filter Kategori (Semua, KTP-el, SIM, STNK)
│   │   ├── Pencarian Berdasarkan Nama / Nomor Dokumen
│   │   ├── Kartu Dokumen dengan Status Badge
│   │   └── Rincian Detail Dokumen (Info, Riwayat Versi, Pengingat)
│   │
│   ├── [Tab 3] Tambah Dokumen (Pusat Aksi)
│   │   ├── Pilihan A: Pindai Kamera Langsung / Ambil dari Galeri
│   │   │   ├── Pratinjau Citra & Opsi Foto Ulang (Retake)
│   │   │   ├── Loading Indikator OCR & Klasifikasi
│   │   │   ├── Hasil Prediksi Klasifikasi Dokumen
│   │   │   └── Formulir Review & Koreksi Hasil Ekstraksi
│   │   └── Pilihan B: Input Manual (Formulir Lengkap 3 Kategori)
│   │
│   ├── [Tab 4] Pengingat (Event Reminder)
│   │   ├── Tab Jadwal Akan Datang (Pending)
│   │   ├── Tab Jadwal Telah Lewat / Diproses (Sent)
│   │   └── Rincian Jadwal Jatuh Tempo Terkait Dokumen
│   │
│   └── [Tab 5] Panduan & Profil
│       ├── Panduan Resmi KTP-el (Dukcapil / IKD)
│       ├── Panduan Resmi Perpanjangan SIM (Satpas, SIM Keliling, SINAR)
│       ├── Panduan Resmi Pajak & STNK (Samsat & SIGNAL)
│       └── Tombol Logout Akun (Pembersihan Token Sesi Aman)
```

---

## 4. Alur Layar Pemindaian (Scan Flow)

```
[Pilih Kamera / Galeri]
          │
          ▼
[Pratinjau Citra] ──► [Foto Ulang jika Buram / Gelap]
          │ (Kirim ke /api/ocr)
          ▼
[Hasil Klasifikasi Jenis Dokumen]
  ├── Bila Confidence >= 70%: Otomatis terpilih (KTP / SIM / STNK)
  └── Bila Confidence < 70%: Tampilkan peringatan & minta user memilih kategori
          │
          ▼
[Formulir Review Hasil HIE]
  ├── Kolom yang berhasil diekstrak otomatis terisi
  ├── Kolom yang ragu/kosong ditandai highlight warning
  └── Pengguna dapat mengoreksi data sebelum klik Simpan
          │
          ▼
[Simpan ke Database & Aktifkan Event Reminder]
```

---

## 5. Keamanan & Penanganan Sesi Perangkat

1. **Penyimpanan Kredensial:** Token JWT disimpan dalam penyimpanan aman terenkripsi bawaan OS Android (*Keystore backed SecureStore*), bukan teks biasa, untuk mencegah pencurian token saat ponsel di-root.
2. **Isolasi Log:** Nomor identitas sensitif (seperti NIK, nomor SIM, dan nomor polisi STNK) serta kata sandi tidak boleh dicetak pada console log perangkat produksi.
3. **Pembersihan Cache Gambar:** Citra pratinjau yang tersimpan di direktori cache ponsel harus dibersihkan secara berkala setelah proses pemindaian selesai.
