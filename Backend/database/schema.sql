USE dokumen_masa_berlaku;

CREATE TABLE IF NOT EXISTS users (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(191) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_users_email (email)
);

CREATE TABLE IF NOT EXISTS documents (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    document_type ENUM('SIM', 'STNK', 'PBB') NOT NULL,
    document_number VARCHAR(100) NULL,
    document_name VARCHAR(150) NOT NULL,
    holder_name VARCHAR(150) NULL,
    issue_date DATE NULL,
    expiry_date DATE NOT NULL,
    annual_due_date DATE NULL,
    notes TEXT NULL,
    status ENUM('ACTIVE', 'EXPIRING', 'EXPIRED')
        NOT NULL DEFAULT 'ACTIVE',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_documents_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    INDEX idx_documents_user_id (user_id),
    INDEX idx_documents_expiry_date (expiry_date),
    INDEX idx_documents_annual_due_date (annual_due_date),
    INDEX idx_documents_type (document_type)
);

CREATE TABLE IF NOT EXISTS extraction_results (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT UNSIGNED NOT NULL,
    raw_text LONGTEXT NULL,
    extracted_data JSON NULL,
    extraction_method VARCHAR(100) NULL,
    date_role_confidence DECIMAL(5,2) NULL,
    is_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_extraction_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS document_versions (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT UNSIGNED NOT NULL,
    previous_document_number VARCHAR(100) NULL,
    previous_expiry_date DATE NULL,
    new_document_number VARCHAR(100) NULL,
    new_expiry_date DATE NULL,
    change_notes TEXT NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_version_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT UNSIGNED NOT NULL,
    reminder_date DATE NOT NULL,
    reminder_type ENUM('BEFORE_EXPIRY', 'ON_EXPIRY', 'AFTER_EXPIRY', 'ANNUAL_DUE')
        NOT NULL DEFAULT 'BEFORE_EXPIRY',
    status ENUM('PENDING', 'SENT', 'CANCELLED')
        NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_reminder_document
        FOREIGN KEY (document_id)
        REFERENCES documents(id)
        ON DELETE CASCADE,

    INDEX idx_reminders_date_status (reminder_date, status)
);
