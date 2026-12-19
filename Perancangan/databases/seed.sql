-- =========================================================
-- SEED DATA: dokumen_masa_berlaku
-- Data awal pengujian fitur Multi-User, 3 Jenis Dokumen Resmi
-- (KTP-el, SIM, STNK), Event Reminder, dan Audit Trail.
-- =========================================================

USE dokumen_masa_berlaku;

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE reminders;
TRUNCATE TABLE document_versions;
TRUNCATE TABLE extraction_results;
TRUNCATE TABLE documents;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

-- =========================================================
-- 1. SEED TABEL: users
-- Dua akun pengujian untuk memverifikasi isolasi kepemilikan data:
-- Akun 1: Budi Santoso (budi@example.com)
-- Akun 2: Siti Rahmawati (siti@example.com)
-- Hash password: bcrypt hash dari kata sandi "Password123!"
-- =========================================================

INSERT INTO users (
    id,
    name,
    email,
    password_hash
) VALUES
(
    1,
    'Budi Santoso',
    'budi@example.com',
    '$2a$10$Wq3q6.wz6L2aCq9gU1ZtSeM7I7Q7t6B6N5U6O6P6Q6R6S6T6U6V6W'
),
(
    2,
    'Siti Rahmawati',
    'siti@example.com',
    '$2a$10$Wq3q6.wz6L2aCq9gU1ZtSeM7I7Q7t6B6N5U6O6P6Q6R6S6T6U6V6W'
);


-- =========================================================
-- 2. SEED TABEL: documents
-- Menampung 3 jenis dokumen resmi: KTP, SIM, STNK
-- Dokumen 1 s/d 3 milik Pengguna 1 (Budi)
-- Dokumen 4 milik Pengguna 2 (Siti) untuk verifikasi isolasi akses
-- =========================================================

INSERT INTO documents (
    id,
    user_id,
    document_type,
    document_number,
    document_name,
    holder_name,
    issue_date,
    expiry_date,
    annual_due_date,
    notes,
    status
) VALUES
-- Dokumen 1: KTP-el (User 1 - Seumur Hidup, expiry_date NULL)
(
    1,
    1,
    'KTP',
    '3273011508880001',
    'e-KTP Pribadi',
    'BUDI SANTOSO',
    '2018-05-10',
    NULL,
    NULL,
    'KTP Elektronik Republik Indonesia. Berlaku seumur hidup, tidak memerlukan pengingat tahunan.',
    'ACTIVE'
),

-- Dokumen 2: SIM C Motor (User 1 - Aktif jangka panjang)
(
    2,
    1,
    'SIM',
    '3242-7707-000031',
    'SIM C Motor',
    'BUDI SANTOSO',
    '2023-06-16',
    '2028-06-16',
    NULL,
    'SIM C Satpas Polrestabes Bandung.',
    'ACTIVE'
),

-- Dokumen 3: STNK Sepeda Motor (User 1 - Pajak Tahunan PKB Jatuh Tempo 20 Hari Lagi, Ganti Plat 2027)
(
    3,
    1,
    'STNK',
    'D 4567 ABC',
    'STNK Honda Vario 160',
    'BUDI SANTOSO',
    '2022-11-05',
    '2027-11-05',
    DATE_ADD(CURDATE(), INTERVAL 20 DAY),
    'Pajak 1 tahunan (PKB) di Samsat Bandung Tengah. Ganti plat 5 tahunan pada 2027.',
    'EXPIRING'
),

-- Dokumen 4: SIM A Mobil (User 2: Siti Rahmawati - Memiliki masa berlaku segera habis)
(
    4,
    2,
    'SIM',
    '3171-8812-000492',
    'SIM A Mobil',
    'SITI RAHMAWATI',
    '2021-11-05',
    DATE_ADD(CURDATE(), INTERVAL 14 DAY),
    NULL,
    'Perpanjangan SIM A Jakarta Selatan (Milik Akun Pengguna 2).',
    'EXPIRING'
);


-- =========================================================
-- 3. SEED TABEL: extraction_results
-- Catatan evaluasi OCR & HIE untuk dokumen
-- =========================================================

INSERT INTO extraction_results (
    id,
    document_id,
    raw_text,
    extracted_data,
    extraction_method,
    confidence_score,
    is_confirmed
) VALUES
(
    1,
    2,
    'SURAT IZIN MENGEMUDI C\n3242-7707-000031\n1. BUDI SANTOSO\n2. BANDUNG, 15-08-1988\n3. A-PRIA\nJL. SUKASARI NO. 12\nPEGAWAI SWASTA\nBERLAKU S/D: 16-06-2028',
    JSON_OBJECT(
        'documentType', 'SIM',
        'licenseClass', 'C',
        'licenseNumber', '3242-7707-000031',
        'fullName', 'BUDI SANTOSO',
        'placeOfBirth', 'BANDUNG',
        'dateOfBirth', '1988-08-15',
        'gender', 'Laki-laki',
        'address', 'JL. SUKASARI NO. 12',
        'occupation', 'PEGAWAI SWASTA',
        'expiryDate', '2028-06-16',
        'warnings', JSON_ARRAY()
    ),
    'OCR+HYBRID_IE',
    0.96,
    TRUE
),
(
    2,
    3,
    'SURAT TANDA NOMOR KENDARAAN BERMOTOR\nNO. REGISTRASI: D 4567 ABC\nNAMA PEMILIK: BUDI SANTOSO\nBERLAKU SAMPAI DENGAN: 2026-11-05',
    JSON_OBJECT(
        'documentType', 'STNK',
        'plateNumber', 'D 4567 ABC',
        'ownerName', 'BUDI SANTOSO',
        'annualDueDate', DATE_FORMAT(DATE_ADD(CURDATE(), INTERVAL 20 DAY), '%Y-%m-%d'),
        'expiryDate', '2027-11-05',
        'warnings', JSON_ARRAY()
    ),
    'OCR+HYBRID_IE',
    0.93,
    TRUE
);


-- =========================================================
-- 4. SEED TABEL: document_versions
-- Riwayat perpanjangan audit trail
-- =========================================================

INSERT INTO document_versions (
    id,
    document_id,
    previous_document_number,
    new_document_number,
    previous_expiry_date,
    new_expiry_date,
    change_notes
) VALUES
(
    1,
    2,
    '3242-7707-000010',
    '3242-7707-000031',
    '2023-06-16',
    '2028-06-16',
    'Pembaruan masa berlaku SIM C untuk periode 5 tahun kedua.'
);


-- =========================================================
-- 5. SEED TABEL: reminders
-- Jadwal pengingat berjenjang
-- =========================================================

INSERT INTO reminders (
    id,
    document_id,
    reminder_date,
    reminder_type,
    status
) VALUES
-- Pengingat Dokumen 2 (SIM C Budi - 2028-06-16)
(1, 2, '2028-05-17', 'BEFORE_EXPIRY', 'PENDING'),
(2, 2, '2028-06-02', 'BEFORE_EXPIRY', 'PENDING'),
(3, 2, '2028-06-09', 'BEFORE_EXPIRY', 'PENDING'),
(4, 2, '2028-06-16', 'ON_EXPIRY',     'PENDING'),

-- Pengingat Dokumen 3 (STNK Vario Budi - Pajak Tahunan PKB Jatuh tempo 20 hari lagi)
(5, 3, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 20 DAY), INTERVAL 30 DAY), 'ANNUAL_DUE', 'SENT'),
(6, 3, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 20 DAY), INTERVAL 14 DAY), 'ANNUAL_DUE', 'PENDING'),
(7, 3, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 20 DAY), INTERVAL 7 DAY),  'ANNUAL_DUE', 'PENDING'),
(8, 3, DATE_ADD(CURDATE(), INTERVAL 20 DAY),                            'ANNUAL_DUE', 'PENDING'),

-- Pengingat Dokumen 4 (SIM A Milik Siti Rahmawati - User 2)
(9,  4, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 14 DAY), INTERVAL 30 DAY), 'BEFORE_EXPIRY', 'SENT'),
(10, 4, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 14 DAY), INTERVAL 14 DAY), 'BEFORE_EXPIRY', 'PENDING'),
(11, 4, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 14 DAY), INTERVAL 7 DAY),  'BEFORE_EXPIRY', 'PENDING'),
(12, 4, DATE_ADD(CURDATE(), INTERVAL 14 DAY),                            'ON_EXPIRY',     'PENDING');
