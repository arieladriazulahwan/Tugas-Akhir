-- =========================================================
-- DATABASE: dokumen_masa_berlaku
-- Aplikasi Pengelolaan Dokumen dan Masa Berlaku
-- Multi-User Authentication & 3 Official Document Types (KTP, SIM, STNK)
--
-- Catatan:
-- File ini merupakan dokumentasi rancangan skema database.
-- Untuk database aktif yang sudah berisi data, gunakan skrip migrasi
-- agar data pengujian yang ada tidak hilang.
-- =========================================================

CREATE DATABASE IF NOT EXISTS dokumen_masa_berlaku;

USE dokumen_masa_berlaku;


-- =========================================================
-- TABEL 1: users
-- Tujuan:
-- Menyimpan identitas akun pengguna dan hash kata sandi
-- untuk membatasi akses data dokumen secara terisolasi per akun.
-- =========================================================

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY
    COMMENT 'ID unik setiap akun pengguna',

    name VARCHAR(150) NOT NULL
    COMMENT 'Nama lengkap pengguna',

    email VARCHAR(191) NOT NULL UNIQUE
    COMMENT 'Alamat email pengguna yang digunakan untuk login (unik)',

    password_hash VARCHAR(255) NOT NULL
    COMMENT 'Hash kata sandi pengguna yang disimpan menggunakan algoritma aman (bcrypt/argon2)',

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    COMMENT 'Waktu registrasi akun dibuat',

    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    COMMENT 'Waktu terakhir data akun diperbarui',

    INDEX idx_users_email (email)
)
COMMENT = 'Akun pengguna aplikasi untuk kontrol akses dan kepemilikan data dokumen';


-- =========================================================
-- TABEL 2: documents
-- Tujuan:
-- Menyimpan data utama 3 dokumen resmi Indonesia (KTP-el, SIM, STNK).
-- Setiap dokumen terikat pada user_id pemilik akun.
-- =========================================================

CREATE TABLE IF NOT EXISTS documents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY
    COMMENT 'ID unik setiap dokumen yang dibuat oleh sistem',

    user_id BIGINT UNSIGNED NOT NULL
    COMMENT 'ID pengguna pemilik dokumen. Mengacu pada tabel users.id',

    document_type ENUM('KTP', 'SIM', 'STNK') NOT NULL
    COMMENT 'Kategori dokumen resmi: KTP (KTP-el), SIM, atau STNK',

    document_number VARCHAR(100) NULL
    COMMENT 'Nomor identitas yang tercantum pada dokumen fisik (NIK, No SIM, No Registrasi/Plat STNK)',

    document_name VARCHAR(150) NOT NULL
    COMMENT 'Label tampilan dokumen, misalnya KTP Pribadi, SIM C Motor, STNK Vario',

    holder_name VARCHAR(150) NULL
    COMMENT 'Nama pemilik dokumen sebagaimana tercantum pada fisik dokumen',

    issue_date DATE NULL
    COMMENT 'Tanggal penerbitan dokumen. NULL jika tidak tertera atau tidak terbaca',

    expiry_date DATE NULL
    COMMENT 'Tanggal berakhir masa berlaku dokumen (5 tahunan SIM/STNK). NULL untuk KTP-el (seumur hidup)',

    annual_due_date DATE NULL
    COMMENT 'Tanggal jatuh tempo kewajiban pajak tahunan (khusus PKB 1 tahunan STNK)',

    notes TEXT NULL
    COMMENT 'Catatan tambahan pengguna (alamat, lokasi Satpas/Samsat, nomor rangka/mesin)',

    status ENUM('ACTIVE', 'EXPIRING', 'EXPIRED')
        NOT NULL DEFAULT 'ACTIVE'
    COMMENT 'Status masa berlaku dokumen (ACTIVE = aman, EXPIRING = <= 30 hari, EXPIRED = lewat)',

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    COMMENT 'Waktu data dokumen pertama kali disimpan',

    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
    COMMENT 'Waktu terakhir data dokumen diubah',

    CONSTRAINT fk_documents_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    INDEX idx_documents_user_id (user_id),
    INDEX idx_documents_expiry_date (expiry_date),
    INDEX idx_documents_type (document_type)
)
COMMENT = 'Data utama dokumen identitas milik pengguna terotentikasi';


-- =========================================================
-- TABEL 3: extraction_results
-- Tujuan:
-- Menyimpan riwayat hasil OCR dan proses Hybrid Information Extraction
-- untuk keperluan evaluasi akurasi dan jejak verifikasi.
-- =========================================================

CREATE TABLE IF NOT EXISTS extraction_results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY
    COMMENT 'ID unik untuk setiap catatan hasil ekstraksi',

    document_id BIGINT UNSIGNED NOT NULL
    COMMENT 'ID dokumen yang menjadi sumber proses OCR dan ekstraksi',

    raw_text LONGTEXT NULL
    COMMENT 'Teks mentah keluaran OCR Tesseract sebelum diproses HIE',

    extracted_data JSON NULL
    COMMENT 'Data entitas terstruktur hasil HIE (nomor, nama, tanggal, dll.) dalam format JSON',

    extraction_method VARCHAR(100) NULL
    COMMENT 'Metode atau versi pipeline ekstraksi yang digunakan (misal: OCR+HYBRID_IE)',

    confidence_score DECIMAL(5,4) NULL
    COMMENT 'Nilai keyakinan model klasifikasi/ekstraksi (rentang 0.0000 sampai 1.0000)',

    is_confirmed BOOLEAN NOT NULL DEFAULT FALSE
    COMMENT 'Status apakah hasil ekstraksi sudah diperiksa dan disetujui pengguna',

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    COMMENT 'Waktu hasil ekstraksi dicatat',

    CONSTRAINT fk_extraction_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE,

    INDEX idx_extraction_document_id (document_id)
)
COMMENT = 'Riwayat hasil OCR dan Hybrid Information Extraction untuk evaluasi';


-- =========================================================
-- TABEL 4: document_versions
-- Tujuan:
-- Mencatat riwayat pembaruan/perpanjangan masa berlaku dokumen
-- sebagai audit trail perubahan data sebelumnya vs data baru.
-- =========================================================

CREATE TABLE IF NOT EXISTS document_versions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY
    COMMENT 'ID unik catatan riwayat versi dokumen',

    document_id BIGINT UNSIGNED NOT NULL
    COMMENT 'ID dokumen utama yang mengalami perubahan',

    previous_document_number VARCHAR(100) NULL
    COMMENT 'Nomor dokumen sebelum diperbarui',

    previous_expiry_date DATE NULL
    COMMENT 'Tanggal kedaluwarsa dokumen sebelum diperbarui',

    new_document_number VARCHAR(100) NULL
    COMMENT 'Nomor dokumen setelah diperbarui',

    new_expiry_date DATE NULL
    COMMENT 'Tanggal kedaluwarsa baru setelah dokumen diperpanjang (NULL untuk KTP-el seumur hidup)',

    change_notes TEXT NULL
    COMMENT 'Keterangan perpanjangan atau catatan pembaharuan',

    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    COMMENT 'Waktu perubahan data dokumen dicatat',

    CONSTRAINT fk_version_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE,

    INDEX idx_version_document_id (document_id)
)
COMMENT = 'Riwayat audit trail perubahan dan perpanjangan dokumen';


-- =========================================================
-- TABEL 5: reminders
-- Tujuan:
-- Menyimpan jadwal pengingat masa berlaku dokumen.
-- Jadwal dihitung otomatis berdasarkan tanggal kedaluwarsa dokumen.
-- =========================================================

CREATE TABLE IF NOT EXISTS reminders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY
    COMMENT 'ID unik setiap jadwal pengingat',

    document_id BIGINT UNSIGNED NOT NULL
    COMMENT 'ID dokumen yang terkait dengan pengingat',

    reminder_date DATE NOT NULL
    COMMENT 'Tanggal pengingat harus dipicu dan dikirim ke perangkat',

    reminder_type ENUM('BEFORE_EXPIRY', 'ON_EXPIRY', 'AFTER_EXPIRY', 'ANNUAL_DUE')
        NOT NULL DEFAULT 'BEFORE_EXPIRY'
    COMMENT 'BEFORE_EXPIRY (H-pra), ON_EXPIRY (Hari-H), AFTER_EXPIRY (H+ pasca), ANNUAL_DUE (PKB tahunan)',

    status ENUM('PENDING', 'SENT', 'CANCELLED')
        NOT NULL DEFAULT 'PENDING'
    COMMENT 'Status pengingat: PENDING (menunggu), SENT (sudah dikirim), CANCELLED (dibatalkan)',

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    COMMENT 'Waktu jadwal pengingat dibuat',

    CONSTRAINT fk_reminder_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE,

    INDEX idx_reminders_date_status (reminder_date, status),
    INDEX idx_reminders_document_id (document_id)
)
COMMENT = 'Jadwal dan status pengiriman pengingat masa berlaku dokumen';
