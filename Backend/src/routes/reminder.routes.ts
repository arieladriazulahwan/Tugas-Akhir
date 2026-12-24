import { Router, Response } from "express";
import { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { pool } from "../db";
import { authenticateToken, AuthenticatedRequest } from "../middlewares/auth.middleware";

const router = Router();

// Seluruh rute pengingat diproteksi oleh middleware autentikasi token JWT
router.use(authenticateToken);

const reminderStatusSchema = z.object({
  status: z.enum(["PENDING", "SENT", "CANCELLED"]),
});

// GET /api/reminders - Menampilkan jadwal pengingat untuk dokumen milik user yang login
// Mendukung query opsional: ?status=PENDING|SENT|CANCELLED dan ?document_id=<id>
router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  try {
    const conditions: string[] = ["d.user_id = ?"];
    const params: Array<string | number> = [userId];

    if (req.query.status) {
      const status = String(req.query.status).trim().toUpperCase();
      if (["PENDING", "SENT", "CANCELLED"].includes(status)) {
        conditions.push("r.status = ?");
        params.push(status);
      }
    }

    if (req.query.document_id) {
      const docId = Number(req.query.document_id);
      if (Number.isSafeInteger(docId) && docId > 0) {
        conditions.push("r.document_id = ?");
        params.push(docId);
      }
    }

    if (req.query.within_days) {
      const withinDays = Number(req.query.within_days);
      if (Number.isSafeInteger(withinDays) && withinDays > 0) {
        conditions.push("r.reminder_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)");
        params.push(withinDays);
      }
    }

    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT
        r.id,
        r.document_id,
        d.document_name,
        d.document_type,
        d.expiry_date,
        d.annual_due_date,
        r.reminder_date,
        r.reminder_type,
        r.status
      FROM reminders r
      JOIN documents d ON d.id = r.document_id
      WHERE ${conditions.join(" AND ")}
      ORDER BY r.reminder_date ASC`,
      params
    );

    res.json({
      success: true,
      data: rows,
    });
  } catch (error) {
    console.error("Gagal mengambil pengingat:", error);

    res.status(500).json({
      success: false,
      message: "Gagal mengambil jadwal pengingat.",
    });
  }
});

// PATCH /api/reminders/:id/status - Memperbarui status pengingat (misal PENDING -> SENT setelah notifikasi terkirim)
router.patch("/:id/status", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const reminderId = Number(req.params.id);

  if (!Number.isSafeInteger(reminderId) || reminderId < 1) {
    res.status(400).json({
      success: false,
      message: "ID pengingat tidak valid.",
    });
    return;
  }

  const validation = reminderStatusSchema.safeParse(req.body);
  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Status pengingat tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  try {
    const [existing] = await pool.execute<RowDataPacket[]>(
      `SELECT r.id
       FROM reminders r
       JOIN documents d ON d.id = r.document_id
       WHERE r.id = ? AND d.user_id = ?`,
      [reminderId, userId]
    );

    if (existing.length === 0) {
      res.status(404).json({
        success: false,
        message: "Jadwal pengingat tidak ditemukan.",
      });
      return;
    }

    await pool.execute<ResultSetHeader>(
      `UPDATE reminders SET status = ? WHERE id = ?`,
      [validation.data.status, reminderId]
    );

    res.json({
      success: true,
      message: "Status pengingat berhasil diperbarui.",
      data: {
        id: reminderId,
        status: validation.data.status,
      },
    });
  } catch (error) {
    console.error("Gagal memperbarui status pengingat:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memperbarui status pengingat.",
    });
  }
});

// POST /api/reminders/mark-due - Menandai jadwal pengingat jatuh tempo (<= hari ini) menjadi SENT
router.post("/mark-due", async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;

  try {
    const [result] = await pool.execute<ResultSetHeader>(
      `UPDATE reminders r
       JOIN documents d ON d.id = r.document_id
       SET r.status = 'SENT'
       WHERE d.user_id = ?
         AND r.status = 'PENDING'
         AND r.reminder_date <= CURDATE()`,
      [userId]
    );

    res.json({
      success: true,
      message: `${result.affectedRows} pengingat jatuh tempo ditandai telah dikirim.`,
      data: {
        updatedCount: result.affectedRows,
      },
    });
  } catch (error) {
    console.error("Gagal menyinkronkan pengingat jatuh tempo:", error);
    res.status(500).json({
      success: false,
      message: "Gagal menyinkronkan pengingat jatuh tempo.",
    });
  }
});

export default router;
