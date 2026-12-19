import { Router, Response } from "express";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { pool } from "../db";
import { syncDocumentReminders } from "../services/reminder.service";
import { redactSensitiveRawText } from "../services/information-extraction.service";
import { authenticateToken, AuthenticatedRequest } from "../middlewares/auth.middleware";

const router = Router();

// Seluruh rute dokumen diproteksi oleh middleware autentikasi token JWT
router.use(authenticateToken);

const documentTypes = ["SIM", "KTP", "STNK"] as const;

const optionalDateSchema = z.preprocess(
  (val) => (val === "" ? null : val),
  z.string().date().nullable().optional()
);

const documentFieldsSchema = z.object({
  document_type: z.enum(documentTypes),
  document_number: z.string().trim().max(100).nullable().optional(),
  document_name: z.string().trim().min(1).max(150),
  holder_name: z.string().trim().max(150).nullable().optional(),
  issue_date: optionalDateSchema,
  expiry_date: optionalDateSchema,
  annual_due_date: optionalDateSchema,
  notes: z.string().max(5000).nullable().optional(),
});

function validateDocumentRules(
  data: z.infer<typeof documentFieldsSchema>,
  ctx: z.RefinementCtx
) {
  if (data.document_type === "KTP" && data.expiry_date) {
    ctx.addIssue({
      code: "custom",
      path: ["expiry_date"],
      message: "KTP-el tidak memerlukan tanggal kedaluwarsa rutin.",
    });
  }

  if (data.document_type !== "KTP" && !data.expiry_date) {
    ctx.addIssue({
      code: "custom",
      path: ["expiry_date"],
      message: "Tanggal kedaluwarsa wajib diisi untuk jenis dokumen ini.",
    });
  }

  if (data.document_type !== "STNK" && data.annual_due_date) {
    ctx.addIssue({
      code: "custom",
      path: ["annual_due_date"],
      message: "Tanggal kewajiban tahunan hanya digunakan untuk STNK.",
    });
  }

  if (
    data.issue_date &&
    data.expiry_date &&
    data.issue_date > data.expiry_date
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["issue_date"],
      message: "Tanggal terbit tidak boleh setelah tanggal kedaluwarsa.",
    });
  }
}

const documentSchema = documentFieldsSchema.superRefine(validateDocumentRules);

const confirmOcrSchema = documentFieldsSchema
  .extend({
    holder_name: z.string().trim().min(1).max(150),
    raw_text: z.string().min(1),
    extracted_data: z.record(z.string(), z.unknown()),
    extraction_method: z.string().trim().max(100).optional(),
    confidence_score: z.number().min(0).max(1).nullable().optional(),
  })
  .superRefine(validateDocumentRules);

type DocumentRow = RowDataPacket & {
  id: number;
  user_id: number;
  document_type: (typeof documentTypes)[number];
  document_number: string | null;
  document_name: string;
  holder_name: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  annual_due_date: string | null;
  notes: string | null;
  status: "ACTIVE" | "EXPIRING" | "EXPIRED";
};

function calculateStatus(
  expiryDate: string | null,
  annualDueDate?: string | null
): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let minDifference = Infinity;
  let hasDate = false;

  if (expiryDate) {
    const expiry = new Date(`${expiryDate.slice(0, 10)}T00:00:00`);
    const diff = Math.ceil((expiry.getTime() - today.getTime()) / 86400000);
    minDifference = Math.min(minDifference, diff);
    hasDate = true;
  }

  if (annualDueDate) {
    const annual = new Date(`${annualDueDate.slice(0, 10)}T00:00:00`);
    const diff = Math.ceil((annual.getTime() - today.getTime()) / 86400000);
    minDifference = Math.min(minDifference, diff);
    hasDate = true;
  }

  // KTP tidak memiliki kedaluwarsa rutin (Seumur Hidup).
  if (!hasDate) return "ACTIVE";

  if (minDifference < 0) return "EXPIRED";
  if (minDifference <= 30) return "EXPIRING";
  return "ACTIVE";
}

function toDateString(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  const result = String(value).slice(0, 10);
  return result === "Invalid " ? null : result;
}

// GET /api/documents - Hanya mengambil dokumen milik user_id yang sedang login
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  try {
    const [rows] = await pool.execute<DocumentRow[]>(
      `SELECT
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
        CASE
          WHEN expiry_date IS NULL AND annual_due_date IS NULL THEN 'ACTIVE'
          WHEN LEAST(COALESCE(expiry_date, '9999-12-31'), COALESCE(annual_due_date, '9999-12-31')) < CURDATE() THEN 'EXPIRED'
          WHEN LEAST(COALESCE(expiry_date, '9999-12-31'), COALESCE(annual_due_date, '9999-12-31')) <= DATE_ADD(CURDATE(), INTERVAL 30 DAY)
            THEN 'EXPIRING'
          ELSE 'ACTIVE'
        END AS status,
        created_at,
        updated_at
      FROM documents
      WHERE user_id = ?
      ORDER BY
        expiry_date IS NULL ASC,
        expiry_date ASC`,
      [userId]
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error("Gagal mengambil dokumen:", error);
    res.status(500).json({
      success: false,
      message: "Gagal mengambil daftar dokumen.",
    });
  }
});

// POST /api/documents/confirm-ocr - Menyimpan dokumen hasil OCR terikat pada user_id
router.post("/confirm-ocr", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const validation = confirmOcrSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Data konfirmasi OCR tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  const data = validation.data;
  const expiryDate = data.expiry_date ?? null;
  const annualDueDate = data.annual_due_date ?? null;
  const computedStatus = calculateStatus(expiryDate, annualDueDate);
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [documentResult] = await connection.execute<ResultSetHeader>(
      `INSERT INTO documents (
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
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        data.document_type,
        data.document_number ?? null,
        data.document_name,
        data.holder_name,
        data.issue_date ?? null,
        expiryDate,
        annualDueDate,
        data.notes ?? null,
        computedStatus,
      ]
    );

    const documentId = documentResult.insertId;

    await connection.execute<ResultSetHeader>(
      `INSERT INTO extraction_results (
        document_id,
        raw_text,
        extracted_data,
        extraction_method,
        confidence_score,
        is_confirmed
      ) VALUES (?, ?, ?, ?, ?, ?)`,
      [
        documentId,
        redactSensitiveRawText(data.raw_text),
        JSON.stringify(data.extracted_data),
        data.extraction_method ?? "OCR+HYBRID_IE",
        data.confidence_score ?? null,
        1,
      ]
    );

    await syncDocumentReminders(
      documentId,
      expiryDate,
      connection,
      {
        documentType: data.document_type,
        annualDueDate,
      }
    );

    await connection.commit();

    res.status(201).json({
      success: true,
      message: "Dokumen dan hasil ekstraksi berhasil disimpan.",
      data: {
        id: documentId,
        user_id: userId,
        document_type: data.document_type,
        document_number: data.document_number ?? null,
        document_name: data.document_name,
        holder_name: data.holder_name,
        issue_date: data.issue_date ?? null,
        expiry_date: expiryDate,
        annual_due_date: annualDueDate,
        notes: data.notes ?? null,
        status: calculateStatus(expiryDate, annualDueDate),
        extraction_confirmed: true,
      },
    });
  } catch (error) {
    await connection.rollback();
    console.error("Gagal mengonfirmasi hasil OCR:", error);

    res.status(500).json({
      success: false,
      message: "Gagal menyimpan dokumen dan hasil ekstraksi.",
    });
  } finally {
    connection.release();
  }
});

// GET /api/documents/:id - Mengambil detail dokumen milik user_id
router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(400).json({
        success: false,
        message: "ID dokumen tidak valid.",
      });
      return;
    }

    const [rows] = await pool.execute<DocumentRow[]>(
      "SELECT * FROM documents WHERE id = ? AND user_id = ?",
      [id, userId]
    );

    if (rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Dokumen tidak ditemukan.",
      });
      return;
    }

    const [versionRows] = await pool.execute<RowDataPacket[]>(
      `SELECT * FROM document_versions WHERE document_id = ? ORDER BY id DESC`,
      [id]
    );

    const [reminderRows] = await pool.execute<RowDataPacket[]>(
      `SELECT id, document_id, reminder_date, reminder_type, status, created_at
       FROM reminders
       WHERE document_id = ?
       ORDER BY reminder_date ASC`,
      [id]
    );

    const versions = versionRows.map((v) => ({
      ...v,
      changed_at: v.changed_at ?? v.created_at ?? null,
    }));

    const document = {
      ...rows[0],
      status: calculateStatus(
        toDateString(rows[0].expiry_date),
        toDateString(rows[0].annual_due_date)
      ),
      versions,
      reminders: reminderRows,
    };

    res.json({ success: true, data: document });
  } catch (error) {
    console.error("Gagal mengambil detail dokumen:", error);
    res.status(500).json({
      success: false,
      message: "Gagal mengambil detail dokumen.",
    });
  }
});

// POST /api/documents - Menambahkan dokumen baru terikat pada user_id
router.post("/", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const validation = documentSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Data dokumen tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  const data = validation.data;
  const expiryDate = data.expiry_date ?? null;
  const annualDueDate = data.annual_due_date ?? null;
  const computedStatus = calculateStatus(expiryDate, annualDueDate);

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [result] = await connection.execute<ResultSetHeader>(
      `INSERT INTO documents (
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
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        userId,
        data.document_type,
        data.document_number ?? null,
        data.document_name,
        data.holder_name ?? null,
        data.issue_date ?? null,
        expiryDate,
        annualDueDate,
        data.notes ?? null,
        computedStatus,
      ]
    );

    await syncDocumentReminders(
      result.insertId,
      expiryDate,
      connection,
      {
        documentType: data.document_type,
        annualDueDate,
      }
    );

    await connection.commit();

    res.status(201).json({
      success: true,
      message: "Dokumen berhasil ditambahkan.",
      data: {
        id: result.insertId,
        user_id: userId,
        ...data,
        document_number: data.document_number ?? null,
        holder_name: data.holder_name ?? null,
        issue_date: data.issue_date ?? null,
        expiry_date: expiryDate,
        annual_due_date: annualDueDate,
        notes: data.notes ?? null,
        status: calculateStatus(expiryDate, annualDueDate),
      },
    });
  } catch (error) {
    await connection.rollback();
    console.error("Gagal menambahkan dokumen:", error);

    res.status(500).json({
      success: false,
      message: "Gagal menyimpan dokumen ke database.",
    });
  } finally {
    connection.release();
  }
});

// PUT /api/documents/:id - Memperbarui dokumen milik user_id
router.put("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const validation = documentSchema.safeParse(req.body);

  if (!Number.isSafeInteger(id) || id < 1) {
    res.status(400).json({
      success: false,
      message: "ID dokumen tidak valid.",
    });
    return;
  }

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Data dokumen tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  const data = validation.data;
  const expiryDate = data.expiry_date ?? null;
  const annualDueDate = data.annual_due_date ?? null;
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [existingRows] = await connection.execute<RowDataPacket[]>(
      `SELECT *
       FROM documents
       WHERE id = ? AND user_id = ?
       FOR UPDATE`,
      [id, userId]
    );

    if (existingRows.length === 0) {
      await connection.rollback();

      res.status(404).json({
        success: false,
        message: "Dokumen tidak ditemukan.",
      });
      return;
    }

    const oldDocument = existingRows[0];
    const oldExpiryDate = toDateString(oldDocument.expiry_date);
    const oldAnnualDueDate = toDateString(oldDocument.annual_due_date);
    const oldDocumentNumber = oldDocument.document_number ?? null;
    const newDocumentNumber = data.document_number ?? null;

    const expiryChanged = oldExpiryDate !== expiryDate;
    const annualDueDateChanged = oldAnnualDueDate !== annualDueDate;
    const numberChanged = oldDocumentNumber !== newDocumentNumber;
    const computedStatus = calculateStatus(expiryDate, annualDueDate);

    await connection.execute(
      `UPDATE documents
       SET document_type = ?,
           document_number = ?,
           document_name = ?,
           holder_name = ?,
           issue_date = ?,
           expiry_date = ?,
           annual_due_date = ?,
           notes = ?,
           status = ?
       WHERE id = ? AND user_id = ?`,
      [
        data.document_type,
        newDocumentNumber,
        data.document_name,
        data.holder_name ?? null,
        data.issue_date ?? null,
        expiryDate,
        annualDueDate,
        data.notes ?? null,
        computedStatus,
        id,
        userId,
      ]
    );

    if (expiryChanged || numberChanged || annualDueDateChanged) {
      const changeNotes: string[] = [];

      if (numberChanged) {
        changeNotes.push("Nomor dokumen diperbarui.");
      }

      if (expiryChanged) {
        changeNotes.push(
          `Tanggal kedaluwarsa berubah dari ${
            oldExpiryDate ?? "tidak ada"
          } menjadi ${
            expiryDate ?? "tidak ada"
          }.`
        );
      }

      if (annualDueDateChanged) {
        changeNotes.push(
          `Tanggal kewajiban tahunan berubah dari ${
            oldAnnualDueDate ?? "tidak ada"
          } menjadi ${
            annualDueDate ?? "tidak ada"
          }.`
        );
      }

      await connection.execute(
        `INSERT INTO document_versions (
          document_id,
          previous_document_number,
          new_document_number,
          previous_expiry_date,
          new_expiry_date,
          change_notes
        ) VALUES (?, ?, ?, ?, ?, ?)`,
        [
          id,
          oldDocumentNumber,
          newDocumentNumber,
          oldExpiryDate,
          expiryDate,
          changeNotes.join(" "),
        ]
      );
    }

    await syncDocumentReminders(
      id,
      expiryDate,
      connection,
      {
        documentType: data.document_type,
        annualDueDate,
      }
    );

    await connection.commit();

    res.json({
      success: true,
      message: "Dokumen berhasil diperbarui dan jadwal pengingat disinkronkan.",
      data: {
        id,
        user_id: userId,
        ...data,
        document_number: newDocumentNumber,
        holder_name: data.holder_name ?? null,
        issue_date: data.issue_date ?? null,
        expiry_date: expiryDate,
        annual_due_date: annualDueDate,
        notes: data.notes ?? null,
        status: calculateStatus(expiryDate, annualDueDate),
      },
    });
  } catch (error) {
    await connection.rollback();
    console.error("Gagal memperbarui dokumen:", error);

    res.status(500).json({
      success: false,
      message: "Gagal memperbarui dokumen atau menyimpan riwayatnya.",
    });
  } finally {
    connection.release();
  }
});

// DELETE /api/documents/:id - Menghapus dokumen milik user_id
router.delete("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  try {
    const id = Number(req.params.id);

    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(400).json({
        success: false,
        message: "ID dokumen tidak valid.",
      });
      return;
    }

    const [result] = await pool.execute<ResultSetHeader>(
      "DELETE FROM documents WHERE id = ? AND user_id = ?",
      [id, userId]
    );

    if (result.affectedRows === 0) {
      res.status(404).json({
        success: false,
        message: "Dokumen tidak ditemukan atau bukan milik Anda.",
      });
      return;
    }

    res.json({
      success: true,
      message: "Dokumen berhasil dihapus.",
    });
  } catch (error) {
    console.error("Gagal menghapus dokumen:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menghapus dokumen.",
    });
  }
});

export default router;
