import { pool } from "./db";
import bcrypt from "bcryptjs";

export async function runMigration() {
  console.log("[MIGRASI] Memulai migrasi database dokumen_masa_berlaku...");
  const conn = await pool.getConnection();

  try {
    // 1. Buat tabel users jika belum ada
    console.log("[MIGRASI] 1. Memeriksa tabel 'users'...");
    await conn.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(150) NOT NULL,
        email VARCHAR(191) NOT NULL UNIQUE,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_users_email (email)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2. Buat akun default jika belum ada
    console.log("[MIGRASI] 2. Memeriksa akun uji Budi dan Siti...");
    const defaultPassword = await bcrypt.hash("Password123!", 10);

    const [userRows]: any = await conn.execute(
      `SELECT id, email FROM users WHERE email IN ('budi@example.com', 'siti@example.com')`
    );

    let budiId: number | null = null;
    let sitiId: number | null = null;

    for (const u of userRows) {
      if (u.email === "budi@example.com") budiId = u.id;
      if (u.email === "siti@example.com") sitiId = u.id;
    }

    if (!budiId) {
      const [resBudi]: any = await conn.execute(
        `INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)`,
        ["Budi Santoso", "budi@example.com", defaultPassword]
      );
      budiId = resBudi.insertId;
      console.log(`[MIGRASI] Akun Budi dibuat dengan ID: ${budiId}`);
    } else {
      console.log(`[MIGRASI] Akun Budi sudah ada (ID: ${budiId})`);
    }

    if (!sitiId) {
      const [resSiti]: any = await conn.execute(
        `INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)`,
        ["Siti Rahmawati", "siti@example.com", defaultPassword]
      );
      sitiId = resSiti.insertId;
      console.log(`[MIGRASI] Akun Siti dibuat dengan ID: ${sitiId}`);
    } else {
      console.log(`[MIGRASI] Akun Siti sudah ada (ID: ${sitiId})`);
    }

    // 3. Periksa kolom pada tabel documents
    console.log("[MIGRASI] 3. Memeriksa kolom tabel 'documents'...");
    const [cols]: any = await conn.execute(`SHOW COLUMNS FROM documents`);
    const colNames = cols.map((c: any) => c.Field);

    // Tambah kolom user_id jika belum ada
    if (!colNames.includes("user_id")) {
      console.log("[MIGRASI] Menambahkan kolom 'user_id' pada tabel documents...");
      await conn.execute(`
        ALTER TABLE documents 
        ADD COLUMN user_id BIGINT UNSIGNED NULL AFTER id
      `);

      // Set user_id untuk baris dokumen yang sudah ada ke akun Budi
      console.log(`[MIGRASI] Menautkan dokumen yang ada ke user_id: ${budiId}...`);
      await conn.execute(`UPDATE documents SET user_id = ? WHERE user_id IS NULL`, [budiId]);

      // Ubah kolom user_id menjadi NOT NULL dan pasang Foreign Key
      console.log("[MIGRASI] Memasang Foreign Key fk_documents_user...");
      await conn.execute(`
        ALTER TABLE documents 
        MODIFY COLUMN user_id BIGINT UNSIGNED NOT NULL,
        ADD CONSTRAINT fk_documents_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        ADD INDEX idx_documents_user_id (user_id)
      `);
    } else {
      console.log("[MIGRASI] Kolom 'user_id' sudah ada pada tabel documents.");
      // Pastikan tidak ada yang null
      await conn.execute(`UPDATE documents SET user_id = ? WHERE user_id IS NULL`, [budiId]);
    }

    // 4. Hapus rekaman KTP-el lama bila ada (sekarang di luar cakupan pengingat sesuai Batasan Masalah)
    //    lalu perbarui ENUM document_type menjadi ('SIM', 'STNK', 'PBB')
    console.log("[MIGRASI] 4. Memperbarui ENUM document_type ('SIM', 'STNK', 'PBB')...");
    await conn.execute(`DELETE FROM documents WHERE document_type = 'KTP'`);
    await conn.execute(`
      ALTER TABLE documents
      MODIFY COLUMN document_type ENUM('SIM', 'STNK', 'PBB') NOT NULL,
      MODIFY COLUMN expiry_date DATE NULL
    `);

    // 5. Tambah kolom annual_due_date untuk STNK jika belum ada
    if (!colNames.includes("annual_due_date")) {
      console.log("[MIGRASI] 5. Menambahkan kolom 'annual_due_date' pada tabel documents...");
      await conn.execute(`
        ALTER TABLE documents
        ADD COLUMN annual_due_date DATE NULL AFTER expiry_date,
        ADD INDEX idx_documents_annual_due_date (annual_due_date)
      `);
    } else {
      console.log("[MIGRASI] Kolom 'annual_due_date' sudah ada pada tabel documents.");
    }

    // 6. Periksa kolom extraction_results agar selaras dengan ERD (date_role_confidence)
    console.log("[MIGRASI] 6. Memeriksa kolom tabel 'extraction_results'...");
    const [extCols]: any = await conn.execute(`SHOW COLUMNS FROM extraction_results`);
    const extColNames = extCols.map((c: any) => c.Field);
    if (extColNames.includes("confidence_score") && !extColNames.includes("date_role_confidence")) {
      await conn.execute(`
        ALTER TABLE extraction_results
        CHANGE COLUMN confidence_score date_role_confidence DECIMAL(5,2) NULL
      `);
    } else if (!extColNames.includes("date_role_confidence")) {
      await conn.execute(`
        ALTER TABLE extraction_results
        ADD COLUMN date_role_confidence DECIMAL(5,2) NULL AFTER extraction_method
      `);
    }

    // 7. Perluas ENUM reminder_type pada tabel reminders (BEFORE_EXPIRY, ON_EXPIRY, AFTER_EXPIRY, ANNUAL_DUE)
    console.log("[MIGRASI] 7. Memperluas ENUM reminder_type pada tabel reminders...");
    await conn.execute(`
      ALTER TABLE reminders
      MODIFY COLUMN reminder_type ENUM('BEFORE_EXPIRY', 'ON_EXPIRY', 'AFTER_EXPIRY', 'ANNUAL_DUE') NOT NULL DEFAULT 'BEFORE_EXPIRY'
    `);

    // 8. Pastikan kolom new_expiry_date pada tabel document_versions dapat bernilai NULL
    console.log("[MIGRASI] 8. Mengatur kolom 'new_expiry_date' pada document_versions menjadi nullable...");
    console.log("[MIGRASI] 7. Mengatur kolom 'new_expiry_date' pada document_versions menjadi nullable...");
    await conn.execute(`
      ALTER TABLE document_versions
      MODIFY COLUMN new_expiry_date DATE NULL
    `);

    console.log("[MIGRASI] Migrasi database selesai dengan sukses dan aman!");
  } catch (error) {
    console.error("[MIGRASI] Terjadi kesalahan saat migrasi:", error);
    throw error;
  } finally {
    conn.release();
  }
}

if (require.main === module) {
  runMigration()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

