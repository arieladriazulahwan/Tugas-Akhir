-- =========================================================
-- SEED DATA: dokumen_masa_berlaku
-- Data awal pengujian fitur Multi-User, 3 Dokumen Bermasa Berlaku
-- (SIM, STNK, SPPT PBB-P2), Event Reminder, dan Audit Trail.
-- =========================================================

USE dokumen_masa_berlaku;

SET FOREIGN_KEY_CHECKS = 0;
TRUNCATE TABLE reminders;
TRUNCATE TABLE document_versions;
TRUNCATE TABLE extraction_results;
TRUNCATE TABLE documents;
TRUNCATE TABLE users;
SET FOREIGN_KEY_CHECKS = 1;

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
-- Dokumen 1: SPPT PBB-P2 (User 1 - Jatuh Tempo Tahunan 21 Hari Lagi)
(
    1,
    1,
    'PBB',
    '72.71.010.001.001-0123.0',
    'SPPT PBB Rumah Palu 2026',
    'BUDI SANTOSO',
    '2026-02-10',
    DATE_ADD(CURDATE(), INTERVAL 21 DAY),
    NULL,
    'Letak Objek: JL. MOH. YAMIN NO. 15 PALU | Tahun Pajak: 2026 | Ketetapan: Rp 245.000',
    'EXPIRING'
),

-- Dokumen 2: SIM C Motor (User 1 - Siklus 5 Tahunan)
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
    'SIM C Satpas Palu.',
    'ACTIVE'
),

-- Dokumen 3: STNK Sepeda Motor (User 1 - Siklus Ganda PKB 1 Thn & Plat 5 Thn)
(
    3,
    1,
    'STNK',
    'DN 4567 ABC',
    'STNK Honda Vario 160',
    'BUDI SANTOSO',
    '2022-11-05',
    '2027-11-05',
    DATE_ADD(CURDATE(), INTERVAL 20 DAY),
    'Pajak 1 tahunan (PKB) di Samsat Palu. Ganti plat 5 tahunan pada 2027.',
    'EXPIRING'
),

-- Dokumen 4: SIM A Mobil (User 2: Siti Rahmawati - Isolasi Akun)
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

INSERT INTO extraction_results (
    id,
    document_id,
    raw_text,
    extracted_data,
    extraction_method,
    date_role_confidence,
    is_confirmed
) VALUES
(
    1,
    2,
    'SURAT IZIN MENGEMUDI C\n3242-****-***031\n1. BUDI SANTOSO\n2. PALU, 15-08-1988\nALAMAT: JL. S*** [REDACTED]\nBERLAKU S/D: 16-06-2028',
    JSON_OBJECT(
        'documentType', 'SIM',
        'licenseClass', 'C',
        'licenseNumber', '3242-7707-000031',
        'fullName', 'BUDI SANTOSO',
        'placeOfBirth', 'PALU',
        'dateOfBirth', '1988-08-15',
        'expiryDate', '2028-06-16',
        'warnings', JSON_ARRAY()
    ),
    'OCR+HYBRID_IE',
    0.96,
    TRUE
),
(
    2,
    1,
    'SPPT PBB TAHUN PAJAK 2026\nNOP: 72.71.***.***.***-****.0\nNAMA WAJIB PAJAK: BUDI SANTOSO\nDITETAPKAN TANGGAL: 10-02-2026',
    JSON_OBJECT(
        'documentType', 'PBB',
        'nop', '72.71.010.001.001-0123.0',
        'taxYear', '2026',
        'taxpayerName', 'BUDI SANTOSO',
        'issueDate', '2026-02-10',
        'warnings', JSON_ARRAY()
    ),
    'OCR+HYBRID_IE',
    0.95,
    TRUE
);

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

INSERT INTO reminders (
    id,
    document_id,
    reminder_date,
    reminder_type,
    status
) VALUES
-- Pengingat Dokumen 1 (SPPT PBB Budi - Jatuh tempo 21 hari lagi)
(1, 1, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 21 DAY), INTERVAL 30 DAY), 'BEFORE_EXPIRY', 'SENT'),
(2, 1, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 21 DAY), INTERVAL 14 DAY), 'BEFORE_EXPIRY', 'PENDING'),
(3, 1, DATE_SUB(DATE_ADD(CURDATE(), INTERVAL 21 DAY), INTERVAL 7 DAY),  'BEFORE_EXPIRY', 'PENDING'),
(4, 1, DATE_ADD(CURDATE(), INTERVAL 21 DAY),                            'ON_EXPIRY',     'PENDING'),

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
