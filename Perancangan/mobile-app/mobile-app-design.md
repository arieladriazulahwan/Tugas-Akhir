# Mobile App Design
## Aplikasi Pengelolaan Masa Berlaku SIM, STNK, dan PBB (PindaiMasa)

## 1. Tujuan & Cakupan

Aplikasi mobile Android **PindaiMasa** mengelola masa berlaku tiga dokumen resmi bermasa berlaku di Indonesia (**SIM, STNK, dan SPPT PBB-P2**) dengan autentikasi akun JWT, prapemrosesan citra, pembacaan OCR, klasifikasi peran tanggal kontekstual, Dual-Metric HIE, dan Event Reminder jarak aktif $\le 1$ tahun. Apabila pengguna memindai KTP-el (berlaku seumur hidup), aplikasi menampilkan pesan penolakan ramah setelah server menghapus berkas foto sementara secara otomatis.

---

## 2. Arsitektur Klien (`Mobile/`)

| Komponen | Implementasi Aktual |
|---|---|
| **Framework & Bahasa** | React Native (Expo Router) + TypeScript |
| **Penyimpanan Token Aman** | `expo-secure-store` pada Android/iOS (web memakai `localStorage`) |
| **Kamera & Galeri** | `expo-image-picker` (`scan.tsx`) |
| **Tinjauan Human-in-the-Loop** | `ocr-review.tsx` — menampilkan skor keyakinan dokumen & peran tanggal ($\tau_c = 0.70$) serta form koreksi manual |
| **Notifikasi Perangkat** | `expo-notifications` (`services/notifications.ts` native Android/iOS; `notifications.web.ts` untuk pratinjau Web tanpa warning listener) |

---

## 3. Struktur Layar Utama

- **`login.tsx` / `register.tsx`**: Autentikasi akun JWT (*SecureStore*) serta *Mode Demo Lokal* opsional.
- **`(tabs)/index.tsx`**: Dasbor ringkasan status (Total SIM/STNK/PBB, Aktif Aman, Segera Jatuh Tempo $\le 30$ hari, Kedaluwarsa) dan pengingat terdekat.
- **`(tabs)/documents.tsx`**: Pencarian, filter kategori (**Semua, SIM, STNK, PBB**), dan filter status masa berlaku.
- **`scan.tsx`**: Pemindaian kamera/galeri dengan pilihan kategori (`Deteksi Otomatis`, `SIM`, `STNK`, `SPPT PBB`), langsung memakai pipeline `HYBRID` di backend dan menampilkan penolakan ramah bila KTP-el seumur hidup terdeteksi (`out_of_scope: true`).
- **`ocr-review.tsx`**: Form verifikasi HITL yang menampilkan skor klasifikasi dokumen, skor klasifikasi peran tanggal (`date_role_confidence`), peringatan, dan opsi koreksi sebelum simpan.
- **`add-manual.tsx`**: Formulir input manual untuk **SIM**, **STNK** (siklus ganda PKB + Plat 5 thn), dan **SPPT PBB** (NOP 18 digit + jatuh tempo tahunan).
- **`document-detail/[id].tsx`**: Detail informasi, edit perpanjangan, jadwal Event Reminder terkait, serta *Audit Trail* (`document_versions`).
- **`(tabs)/reminders.tsx`**, **`(tabs)/profile.tsx`**, dan **`guide.tsx`**: Manajemen jadwal pengingat, preferensi notifikasi & tampilan ringkas, informasi privasi, serta panduan resmi pengurusan **SIM** (Korlantas/SINAR), **STNK** (Samsat/SIGNAL), dan **SPPT PBB-P2** (Bapenda/HKPD). (*Pengujian komparatif `BASELINE` vs `BASELINE_NORM` vs `HYBRID` tersedia melalui API `/api/ocr` dan skrip evaluasi Bab IV di `Backend/`.*)
