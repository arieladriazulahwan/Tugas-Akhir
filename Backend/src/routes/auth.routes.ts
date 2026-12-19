import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { pool } from "../db";
import { authenticateToken, AuthenticatedRequest } from "../middlewares/auth.middleware";

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || "super_secret_jwt_key_docuexpire_ta_2026";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(150),
  email: z.string().trim().email("Format email tidak valid").max(191),
  password: z.string().min(6, "Kata sandi minimal 6 karakter").max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

type UserRow = RowDataPacket & {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
};

function generateToken(user: { id: number; name: string; email: string }): string {
  return jwt.sign(
    { id: user.id, name: user.name, email: user.email },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN as any }
  );
}

// POST /api/auth/register
router.post("/register", async (req: Request, res: Response) => {
  const validation = registerSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Data registrasi tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  const { name, email, password } = validation.data;

  try {
    // 1. Periksa apakah email sudah terdaftar
    const [existing] = await pool.execute<UserRow[]>(
      `SELECT id FROM users WHERE email = ?`,
      [email.toLowerCase()]
    );

    if (existing.length > 0) {
      res.status(400).json({
        success: false,
        message: "Email sudah terdaftar. Silakan gunakan email lain atau login.",
      });
      return;
    }

    // 2. Hash kata sandi
    const passwordHash = await bcrypt.hash(password, 10);

    // 3. Simpan pengguna baru
    const [result] = await pool.execute<ResultSetHeader>(
      `INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)`,
      [name, email.toLowerCase(), passwordHash]
    );

    const newUser = {
      id: result.insertId,
      name,
      email: email.toLowerCase(),
    };

    const token = generateToken(newUser);

    res.status(201).json({
      success: true,
      message: "Registrasi akun berhasil.",
      data: {
        user: newUser,
        token,
      },
    });
  } catch (error) {
    console.error("[AUTH] Gagal registrasi:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat memproses registrasi.",
    });
  }
});

// POST /api/auth/login
router.post("/login", async (req: Request, res: Response) => {
  const validation = loginSchema.safeParse(req.body);

  if (!validation.success) {
    res.status(400).json({
      success: false,
      message: "Data login tidak valid.",
      errors: validation.error.flatten(),
    });
    return;
  }

  const { email, password } = validation.data;

  try {
    const [rows] = await pool.execute<UserRow[]>(
      `SELECT id, name, email, password_hash FROM users WHERE email = ?`,
      [email.toLowerCase()]
    );

    if (rows.length === 0) {
      res.status(401).json({
        success: false,
        message: "Email atau kata sandi salah.",
      });
      return;
    }

    const user = rows[0];
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);

    if (!isPasswordValid) {
      res.status(401).json({
        success: false,
        message: "Email atau kata sandi salah.",
      });
      return;
    }

    const userData = {
      id: user.id,
      name: user.name,
      email: user.email,
    };

    const token = generateToken(userData);

    res.status(200).json({
      success: true,
      message: "Login berhasil.",
      data: {
        user: userData,
        token,
      },
    });
  } catch (error) {
    console.error("[AUTH] Gagal login:", error);
    res.status(500).json({
      success: false,
      message: "Terjadi kesalahan saat memproses login.",
    });
  }
});

// GET /api/auth/me
router.get("/me", authenticateToken, async (req: Request, res: Response) => {
  try {
    const authReq = req as AuthenticatedRequest;
    const userId = authReq.user?.id;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: "Akses tidak sah.",
      });
      return;
    }

    const [rows] = await pool.execute<UserRow[]>(
      `SELECT id, name, email, created_at FROM users WHERE id = ?`,
      [userId]
    );

    if (rows.length === 0) {
      res.status(404).json({
        success: false,
        message: "Pengguna tidak ditemukan.",
      });
      return;
    }

    res.json({
      success: true,
      data: rows[0],
    });
  } catch (error) {
    console.error("[AUTH] Gagal mengambil profil:", error);
    res.status(500).json({
      success: false,
      message: "Gagal memuat profil pengguna.",
    });
  }
});

export default router;
