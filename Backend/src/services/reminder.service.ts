import {
  PoolConnection,
  ResultSetHeader,
} from "mysql2/promise";
import { pool } from "../db";

// Jadwal sebelum kedaluwarsa (SIM & STNK):
// - Peringatan awal: H-30 dan H-14
// - Peringatan intensif harian minggu terakhir: H-7, H-6, H-5, H-4, H-3, H-2, H-1, dan Hari-H (H-0)
const DEFAULT_BEFORE_EXPIRY_DAYS = [30, 14, 7, 6, 5, 4, 3, 2, 1, 0];
const DAILY_AFTER_EXPIRY_DAYS = 7;
const WEEKLY_REMINDER_LIMIT = 52;

export type DocumentType = "SIM" | "KTP" | "STNK";

export interface ReminderOptions {
  documentType?: DocumentType;
  annualDueDate?: string | null;
}

export type ReminderType =
  | "BEFORE_EXPIRY"
  | "ON_EXPIRY"
  | "AFTER_EXPIRY"
  | "ANNUAL_DUE";

export interface ReminderSchedule {
  date: string;
  type: ReminderType;
}

function parseDate(value: string): Date {
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`Tanggal tidak valid: ${value}`);
  }

  return date;
}

function formatDate(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

function buildSchedule(
  targetDate: string,
  reminderType: "EXPIRY" | "ANNUAL",
  documentType: DocumentType = "SIM"
): ReminderSchedule[] {
  const target = parseDate(targetDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const schedules: ReminderSchedule[] = [];

  function addReminder(daysFromTarget: number, type: ReminderType) {
    const date = addDays(target, daysFromTarget);

    if (date < today) {
      return;
    }

    schedules.push({
      date: formatDate(date),
      type: reminderType === "ANNUAL" ? "ANNUAL_DUE" : type,
    });
  }

  // SIM & STNK menggunakan interval 30 hari, 14 hari, hitung mundur harian H-7..H-1, dan Hari-H (H-0)
  for (const daysBefore of DEFAULT_BEFORE_EXPIRY_DAYS) {
    addReminder(
      -daysBefore,
      daysBefore === 0 ? "ON_EXPIRY" : "BEFORE_EXPIRY"
    );
  }

  if (reminderType === "EXPIRY") {
    // Setiap hari selama 7 hari setelah kedaluwarsa.
    for (let day = 1; day <= DAILY_AFTER_EXPIRY_DAYS; day++) {
      addReminder(day, "AFTER_EXPIRY");
    }

    // Setiap 7 hari setelah periode harian, sampai 52 minggu.
    for (let week = 2; week <= WEEKLY_REMINDER_LIMIT; week++) {
      addReminder(week * 7, "AFTER_EXPIRY");
    }
  }

  return schedules;
}

/**
 * Menghasilkan daftar jadwal pengingat siklus penuh untuk 3 jenis dokumen resmi:
 * - KTP-el: Seumur hidup (0 pengingat)
 * - SIM: Siklus 5 tahunan (BEFORE_EXPIRY, ON_EXPIRY, AFTER_EXPIRY)
 * - STNK: Siklus ganda 1 tahunan PKB (ANNUAL_DUE) + 5 tahunan Plat (EXPIRY)
 */
export function generateDocumentReminderSchedules(
  expiryDate: string | null,
  options: ReminderOptions = {}
): ReminderSchedule[] {
  const schedules: ReminderSchedule[] = [];

  // KTP tidak memiliki pengingat kedaluwarsa rutin (seumur hidup).
  if (options.documentType !== "KTP" && expiryDate) {
    schedules.push(
      ...buildSchedule(expiryDate, "EXPIRY", options.documentType)
    );
  }

  // STNK mempunyai jadwal administrasi tahunan (PKB) tersendiri.
  if (options.documentType === "STNK" && options.annualDueDate) {
    schedules.push(
      ...buildSchedule(options.annualDueDate, "ANNUAL", "STNK")
    );
  }

  return schedules;
}

/**
 * Menyinkronkan jadwal pengingat dokumen.
 *
 * Jika connection diberikan, transaksi dikelola oleh pemanggil.
 * Jika tidak, fungsi mengelola transaksinya sendiri.
 */
export async function syncDocumentReminders(
  documentId: number,
  expiryDate: string | null,
  connection?: PoolConnection,
  options: ReminderOptions = {}
): Promise<void> {
  const ownConnection = !connection;
  const conn = connection ?? (await pool.getConnection());

  try {
    if (ownConnection) {
      await conn.beginTransaction();
    }

    // Hapus jadwal pending lama agar tidak menyisakan tanggal lama.
    await conn.execute(
      `DELETE FROM reminders
       WHERE document_id = ?
         AND status = 'PENDING'`,
      [documentId]
    );

    const schedules = generateDocumentReminderSchedules(expiryDate, options);

    for (const reminder of schedules) {
      await conn.execute<ResultSetHeader>(
        `INSERT INTO reminders
          (document_id, reminder_date, reminder_type, status)
         VALUES (?, ?, ?, 'PENDING')`,
        [documentId, reminder.date, reminder.type]
      );
    }

    if (ownConnection) {
      await conn.commit();
    }
  } catch (error) {
    if (ownConnection) {
      await conn.rollback();
    }

    throw error;
  } finally {
    if (ownConnection) {
      conn.release();
    }
  }
}
