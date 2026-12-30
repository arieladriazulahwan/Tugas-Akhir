
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { pool } from "./db";
import { runMigration } from "./migrate";
import authRoutes from "./routes/auth.routes";
import documentRoutes from "./routes/document.routes";
import reminderRoutes from "./routes/reminder.routes";
import ocrRoutes from "./routes/ocr.routes";

dotenv.config();

const app = express();

app.use((req, res, next) => {
  console.log(`[HTTP] ${req.method} ${req.originalUrl}`);
  next();
});

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/ocr", ocrRoutes);

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      success: true,
      message: "Backend dan database berhasil terhubung.",
    });
  } catch (error) {
    console.error("Koneksi database gagal:", error);

    res.status(500).json({
      success: false,
      message: "Backend aktif, tetapi koneksi database gagal.",
    });
  }
});

app.use("/api/documents", documentRoutes);
app.use("/api/reminders", reminderRoutes);

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";

async function startServer() {
  try {
    await runMigration();
  } catch (error) {
    console.error("[BOOT] Peringatan saat sinkronisasi skema database:", error);
  }

  app.listen(PORT, HOST, () => {
    console.log(`Backend berjalan di http://${HOST}:${PORT}`);
  });
}

void startServer();
