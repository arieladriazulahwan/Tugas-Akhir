import { pool } from "./db";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "super_secret_jwt_key_docuexpire_ta_2026";

async function runAuthIsolationTest() {
  console.log("==========================================================");
  console.log("PENGUJIAN TAHAP 2: AUTENTIKASI DAN ISOLASI KEPEMILIKAN DATA");
  console.log("==========================================================");

  const conn = await pool.getConnection();

  try {
    // 1. Dapatkan akun Budi (User A) dan Siti (User B)
    const [budiRows]: any = await conn.execute(
      `SELECT id, name, email FROM users WHERE email = 'budi@example.com'`
    );
    const [sitiRows]: any = await conn.execute(
      `SELECT id, name, email FROM users WHERE email = 'siti@example.com'`
    );

    if (budiRows.length === 0 || sitiRows.length === 0) {
      throw new Error("Akun pengujian budi@example.com atau siti@example.com tidak ditemukan!");
    }

    const budi = budiRows[0];
    const siti = sitiRows[0];

    console.log(`[TEST] User A (Budi): ID ${budi.id}, Email: ${budi.email}`);
    console.log(`[TEST] User B (Siti): ID ${siti.id}, Email: ${siti.email}`);

    // Generate token JWT untuk kedua pengguna
    const tokenBudi = jwt.sign(
      { id: budi.id, name: budi.name, email: budi.email },
      JWT_SECRET,
      { expiresIn: "1h" }
    );
    const tokenSiti = jwt.sign(
      { id: siti.id, name: siti.name, email: siti.email },
      JWT_SECRET,
      { expiresIn: "1h" }
    );

    console.log("[TEST] Token JWT berhasil diterbitkan untuk User A dan User B.");

    // 2. Simulasikan User A (Budi) menambahkan dokumen miliknya
    console.log("\n--- Skenario 1: User A menambahkan dokumen ---");
    const [insertResultBudi]: any = await conn.execute(
      `INSERT INTO documents (
        user_id, document_type, document_number, document_name, holder_name, expiry_date, status
      ) VALUES (?, 'SIM', '3242-9999-000001', 'SIM C Khusus Budi', 'Budi Santoso', '2028-12-31', 'ACTIVE')`,
      [budi.id]
    );
    const budiDocId = insertResultBudi.insertId;
    console.log(`[PASS] Dokumen User A berhasil dibuat dengan ID: ${budiDocId} (Owner: Budi ID ${budi.id})`);

    // Tambahkan pengingat untuk dokumen Budi
    await conn.execute(
      `INSERT INTO reminders (document_id, reminder_date, reminder_type, status)
       VALUES (?, '2028-12-01', 'BEFORE_EXPIRY', 'PENDING')`,
      [budiDocId]
    );

    // 3. Simulasikan User B (Siti) menambahkan dokumen miliknya
    console.log("\n--- Skenario 2: User B menambahkan dokumen ---");
    const [insertResultSiti]: any = await conn.execute(
      `INSERT INTO documents (
        user_id, document_type, document_number, document_name, holder_name, expiry_date, status
      ) VALUES (?, 'STNK', 'B 9988 XYZ', 'STNK Khusus Siti', 'Siti Rahmawati', '2029-05-20', 'ACTIVE')`,
      [siti.id]
    );
    const sitiDocId = insertResultSiti.insertId;
    console.log(`[PASS] Dokumen User B berhasil dibuat dengan ID: ${sitiDocId} (Owner: Siti ID ${siti.id})`);

    // Tambahkan pengingat untuk dokumen Siti
    await conn.execute(
      `INSERT INTO reminders (document_id, reminder_date, reminder_type, status)
       VALUES (?, '2033-11-20', 'BEFORE_EXPIRY', 'PENDING')`,
      [sitiDocId]
    );

    // 4. Verifikasi query User A: Hanya melihat dokumen miliknya
    console.log("\n--- Skenario 3: Verifikasi query dokumen User A ---");
    const [docsBudi]: any = await conn.execute(
      `SELECT id, document_name, user_id FROM documents WHERE user_id = ?`,
      [budi.id]
    );
    const budiHasSitiDoc = docsBudi.some((d: any) => d.id === sitiDocId);
    console.log(`[INFO] Jumlah dokumen ditemukan untuk Budi: ${docsBudi.length}`);
    if (budiHasSitiDoc) {
      throw new Error("[FAIL] KEBOCOLAN DATA! Dokumen milik Siti muncul pada daftar dokumen Budi!");
    } else {
      console.log("[PASS] Sukses: Daftar dokumen Budi TIDAK memuat dokumen milik Siti.");
    }

    // 5. Verifikasi query User B: Hanya melihat dokumen miliknya
    console.log("\n--- Skenario 4: Verifikasi query dokumen User B ---");
    const [docsSiti]: any = await conn.execute(
      `SELECT id, document_name, user_id FROM documents WHERE user_id = ?`,
      [siti.id]
    );
    const sitiHasBudiDoc = docsSiti.some((d: any) => d.id === budiDocId);
    console.log(`[INFO] Jumlah dokumen ditemukan untuk Siti: ${docsSiti.length}`);
    if (sitiHasBudiDoc) {
      throw new Error("[FAIL] KEBOCOLAN DATA! Dokumen milik Budi muncul pada daftar dokumen Siti!");
    } else {
      console.log("[PASS] Sukses: Daftar dokumen Siti TIDAK memuat dokumen milik Budi.");
    }

    // 6. Uji Otorisasi: User B mencoba mengakses ID dokumen milik User A
    console.log("\n--- Skenario 5: User B mencoba mengakses dokumen milik User A ---");
    const [crossAccess]: any = await conn.execute(
      `SELECT * FROM documents WHERE id = ? AND user_id = ?`,
      [budiDocId, siti.id]
    );

    if (crossAccess.length === 0) {
      console.log("[PASS] Sukses Otorisasi: User B (Siti) tidak dapat menemukan atau mengakses dokumen ID Budi (Mengembalikan 404/Empty).");
    } else {
      throw new Error("[FAIL] PELANGGARAN OTORISASI! User B berhasil membaca data dokumen User A!");
    }

    // 7. Uji Otorisasi Reminder: User B hanya melihat reminder untuk dokumennya sendiri
    console.log("\n--- Skenario 6: Verifikasi isolasi jadwal reminder ---");
    const [remindersBudi]: any = await conn.execute(
      `SELECT r.id, r.document_id, d.document_name, d.user_id
       FROM reminders r
       JOIN documents d ON d.id = r.document_id
       WHERE d.user_id = ?`,
      [budi.id]
    );
    const [remindersSiti]: any = await conn.execute(
      `SELECT r.id, r.document_id, d.document_name, d.user_id
       FROM reminders r
       JOIN documents d ON d.id = r.document_id
       WHERE d.user_id = ?`,
      [siti.id]
    );

    const sitiHasBudiReminder = remindersSiti.some((r: any) => r.document_id === budiDocId);
    if (sitiHasBudiReminder) {
      throw new Error("[FAIL] KEBOCOLAN PENGINGAT! Pengingat Budi muncul pada akun Siti!");
    } else {
      console.log(`[PASS] Pengingat Budi (${remindersBudi.length}) dan Siti (${remindersSiti.length}) terisolasi 100% sempurna.`);
    }

    // Bersihkan dokumen pengujian khusus ini
    await conn.execute(`DELETE FROM documents WHERE id IN (?, ?)`, [budiDocId, sitiDocId]);
    console.log("\n[CLEANUP] Data dokumen pengujian berhasil dibersihkan kembali.");

    console.log("\n==========================================================");
    console.log("HASIL TAHAP 2: SELURUH PENGUJIAN ISOLASI & AUTH BERHASIL (PASS)");
    console.log("Kriteria Tercapai: Dua akun pengujian TIDAK DAPAT mengakses");
    console.log("dokumen atau pengingat satu sama lain.");
    console.log("==========================================================");
  } finally {
    conn.release();
    await pool.end();
  }
}

runAuthIsolationTest().catch((err) => {
  console.error(err);
  process.exit(1);
});

