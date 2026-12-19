# Test Plan — Aplikasi PindaiMasa (Pengelolaan Dokumen dan Masa Berlaku)

## 1. Tujuan Pengujian

Dokumen ini menjelaskan rencana pengujian untuk aplikasi mobile pengelolaan dokumen dan masa berlaku (**PindaiMasa**) untuk 3 jenis dokumen resmi Indonesia: **KTP-el, SIM, dan STNK**.

Pengujian bertujuan untuk memastikan bahwa:
1. Autentikasi multi-user berjalan aman dan data terisolasi penuh per akun pengguna (`user_id`).
2. Backend dapat mengelola data dokumen dengan validasi ketat dan aturan bisnis yang tepat.
3. Database menyimpan data dokumen, riwayat versi (*audit trail*), dan pengingat secara konsisten.
4. Modul klasifikasi otomatis dapat memprediksi jenis dokumen berbasis pembobotan fitur teks OCR dengan ambang batas keyakinan ($\ge 70\%$).
5. OCR dapat membaca teks dari gambar dokumen yang didukung (KTP-el, SIM, dan STNK).
6. Hybrid Information Extraction (HIE: *Regular Expression* + *Levenshtein Distance* $\ge 0.75$) dapat mengekstrak atribut penting secara terstruktur dan lebih unggul dibanding *Baseline* (*Regex* murni).
7. Sistem pengingat menghasilkan siklus jadwal lengkap (pra-kedaluwarsa, countdown harian H-7 s/d H-1, Hari-H, dan pasca-kedaluwarsa H+).
8. Pengguna dapat memeriksa dan mengonfirmasi informasi hasil ekstraksi sebelum disimpan (*human-in-the-loop*).
9. File citra sementara dihapus dari server segera setelah pemrosesan selesai demi menjaga privasi pengguna.

## 2. Ruang Lingkup Pengujian

| Komponen | Aspek yang Diuji |
|---|---|
| Autentikasi & Akun | Registrasi akun baru, login kata sandi (bcrypt), penerbitan token JWT, dan isolasi akses antar pengguna (*user isolation*) |
| Backend API | Validasi permintaan (Zod), CRUD dokumen, respons API, dan penanganan kesalahan |
| Database | Relasi 5 tabel (`users`, `documents`, `extraction_results`, `document_versions`, `reminders`), integritas FK cascade, dan konsistensi data |
| Klasifikasi Dokumen | Prediksi jenis dokumen (`KTP`, `SIM`, `STNK`) berbasis pembobotan fitur teks OCR, perhitungan *confidence score*, dan penanganan ambang batas $< 70\%$ |
| OCR | Pembacaan teks dari gambar dokumen menggunakan Tesseract.js (`ind+eng`) dengan prapemrosesan Sharp |
| Hybrid Information Extraction | Ekstraksi NIK, nomor SIM, plat STNK, nama pemegang, tanggal pajak PKB, dan tanggal kedaluwarsa (Uji komparatif `HYBRID` vs `BASELINE`) |
| Event Reminder | Siklus lengkap pra-kedaluwarsa, countdown harian H-7 s/d H-1, Hari-H, pasca-kedaluwarsa H+, pengecualian KTP, dan siklus ganda STNK |
| Aplikasi Mobile / Prototipe | Navigasi, formulir, kamera/galeri, konfirmasi hasil ekstraksi, dan tampilan status dokumen |
| Keamanan & Privasi | Validasi masukan, otorisasi token JWT, dan pembersihan file gambar sementara (*unlink*) |

## 3. Skenario Pengujian Backend dan Database

| ID | Skenario | Hasil yang Diharapkan |
|---|---|---|
| BE-AUTH-01 | Registrasi akun baru dengan data valid | Akun tersimpan di tabel `users` dengan kata sandi ter-hash (bcrypt) dan mengembalikan token JWT |
| BE-AUTH-02 | Login akun dengan email dan kata sandi benar | Autentikasi berhasil dan mengembalikan token JWT valid |
| BE-AUTH-03 | Login dengan kata sandi salah | Permintaan ditolak dengan status `401 Unauthorized` |
| BE-AUTH-04 | Akses endpoint terproteksi tanpa token JWT | Akses ditolak dengan status `401 Unauthorized` |
| BE-AUTH-05 | Verifikasi isolasi data multi-user (User A vs User B) | User A tidak dapat melihat, mengubah, atau menghapus dokumen dan pengingat milik User B |
| BE-DOC-01 | Menambahkan dokumen SIM dengan data valid | Dokumen tersimpan dengan `user_id` pemilik dan jadwal reminder 5 tahunan terhitung |
| BE-DOC-02 | Menambahkan dokumen STNK dengan tanggal PKB tahunan & plat 5 tahunan | Dokumen tersimpan dan jadwal siklus ganda (`ANNUAL_DUE` & `EXPIRY`) terbentuk |
| BE-DOC-03 | Menambahkan dokumen KTP-el (berlaku seumur hidup) | Dokumen tersimpan dengan `expiry_date: null` dan `0` jadwal pengingat |
| BE-DOC-04 | Mengubah tanggal kedaluwarsa pada perpanjangan dokumen | Riwayat tercatat di `document_versions`, jadwal lama dihapus, jadwal baru disinkronkan |
| BE-DOC-05 | Menghapus dokumen | Dokumen beserta versi dan jadwal reminder terhapus secara *cascade* |

## 4. Skenario Pengujian Klasifikasi, OCR, dan HIE (`HYBRID` vs `BASELINE`)

| ID | Skenario | Hasil yang Diharapkan |
|---|---|---|
| OH-CLS-01 | Memindai citra dokumen yang jelas (KTP/SIM/STNK) | Modul mengklasifikasikan jenis dokumen (`KTP`/`SIM`/`STNK`) dengan keyakinan $\ge 70\%$ |
| OH-CLS-02 | Memindai citra dokumen dengan kualitas rendah/ambigu | Keyakinan $< 70\%$ dan sistem mengaktifkan `needs_manual_selection: true` |
| OH-HIE-01 | Mengekstrak data KTP-el | NIK 16 digit, nama lengkap, tempat/tgl lahir, dan alamat terekstraksi tepat |
| OH-HIE-02 | Mengekstrak data SIM | Golongan, nomor SIM 14 digit, nama, dan tanggal kedaluwarsa terekstraksi tepat |
| OH-HIE-03 | Mengekstrak data STNK | Nomor polisi, nama pemilik, tanggal PKB tahunan, dan masa berlaku 5 tahun terekstraksi |
| OH-CMP-01 | Uji komparatif `HYBRID` vs `BASELINE` pada teks OCR berderau | Mode `HYBRID` (*Regex* + *Levenshtein* $\ge 0.75$) berhasil mengekstrak atribut pada label yang salah baca OCR, sedangkan `BASELINE` gagal |
| OH-CONF-01 | Konfirmasi hasil ekstraksi oleh pengguna | Data terkonfirmasi tersimpan ke `documents` dan teks mentah tercatat di `extraction_results` |
| OH-SEC-01 | Pembersihan file gambar sementara | Berkas citra sementara otomatis terhapus (*unlink*) dari disk setelah ekstraksi selesai |

## 5. Skenario Pengujian Event Reminder

| ID | Skenario | Hasil yang Diharapkan |
|---|---|---|
| ER-01 | Dokumen SIM berjarak > 30 hari dari kedaluwarsa | Menghasilkan jadwal H-30, H-14, countdown harian H-7 s/d H-1, Hari-H, dan pasca-kedaluwarsa H+ |
| ER-02 | Dokumen KTP-el ditambahkan | Sistem tidak membuat baris pengingat pada tabel `reminders` (`0` jadwal) |
| ER-03 | Dokumen STNK dengan tanggal PKB tahunan & plat 5 tahunan | Menghasilkan jadwal tahunan bertipe `ANNUAL_DUE` dan jadwal 5 tahunan bertipe `BEFORE_EXPIRY`/`ON_EXPIRY`/`AFTER_EXPIRY` |
| ER-04 | Pengingat pasca-kedaluwarsa (H+) | Terbentuk jadwal darurat H+1 s/d H+7 (harian) dan mingguan hingga 52 minggu bertipe `AFTER_EXPIRY` |
| ER-05 | Perpanjangan dokumen memperbarui masa berlaku | Jadwal pending lama dibatalkan dan jadwal baru dihitung ulang |

## 6. Skrip Pengujian & Evaluasi Terotomasi (`Backend/`)

| Skrip | Cakupan | Perintah |
|---|---|---|
| `test-all-extractions.ts` | Levenshtein Distance, KTP/SIM/STNK HIE vs Baseline, Event Reminder | `npm run test:extraction` |
| `test-ocr-pipeline.ts` | Integrasi Sharp, Tesseract.js (`../OCR`), Klasifikasi, & HIE pada citra sintetis | `npm run test:ocr` |
| `evaluate-bab4.ts` | Evaluasi Confusion Matrix 3 kelas (Precision, Recall, F1) & Exact-Match Ablation | `npm run test:evaluate` |
| `test-auth-isolation.ts` | Isolasi akun multi-user database MySQL (Budi vs Siti) | `npm run test:auth` |
| `test-api-endpoints.ts` | End-to-end HTTP REST API, JWT, CRUD, Audit Trail, OCR `unlink`, & Reminder status | `npm run test:api` |
