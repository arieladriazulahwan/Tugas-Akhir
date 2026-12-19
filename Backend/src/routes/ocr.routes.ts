import { Router, Request, Response } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import { recognizeDocumentText, SupportedDocumentType } from "../services/ocr.service";
import { classifyDocumentText } from "../services/classification.service";
import {
  extractDocumentInformation,
  ExtractionMode,
} from "../services/information-extraction.service";
import { authenticateToken } from "../middlewares/auth.middleware";

const router = Router();
const uploadDirectory = path.resolve("uploads");

// Rute OCR diproteksi token JWT sesuai spesifikasi API
router.use(authenticateToken);

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    fs.mkdir(uploadDirectory, { recursive: true })
      .then(() => callback(null, uploadDirectory))
      .catch((error) => callback(error as Error, uploadDirectory));
  },
  filename: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(
      null,
      `${Date.now()}-${Math.round(Math.random() * 1e9)}${extension}`
    );
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // Maksimal 5MB
  fileFilter: (_req, file, callback) => {
    if (!file.mimetype.startsWith("image/")) {
      callback(new Error("File harus berupa gambar (JPG, PNG, WebP)."));
      return;
    }
    callback(null, true);
  },
});

router.post("/", (req: Request, res: Response) => {
  console.log("[OCR] Request masuk.");

  upload.single("image")(req, res, async (uploadError) => {
    if (uploadError) {
      console.error("[OCR] Upload gagal:", uploadError.message);
      const isClientUploadError =
        uploadError instanceof multer.MulterError ||
        /gambar|JPG|PNG|WebP/i.test(uploadError.message);
      res.status(isClientUploadError ? 400 : 500).json({
        success: false,
        message: uploadError.message,
      });
      return;
    }

    if (!req.file) {
      res.status(400).json({
        success: false,
        message: "Silakan unggah gambar menggunakan form field 'image'.",
      });
      return;
    }

    console.log("[OCR] File diterima:", req.file.originalname);
    console.log("[OCR] Ukuran file:", req.file.size, "bytes");

    try {
      // 1. Ambil opsi document_type manual jika pengguna menentukan jenis tertentu
      let manualType: SupportedDocumentType | null = null;
      if (req.body.document_type) {
        const candidate = String(req.body.document_type).trim().toUpperCase();
        if (["SIM", "KTP", "STNK"].includes(candidate)) {
          manualType = candidate as SupportedDocumentType;
        }
      }

      // Opsi mode ekstraksi untuk eksperimen studi ablasi Bab III & IV ("HYBRID" default, "BASELINE_NORM", atau "BASELINE")
      let extractionMode: ExtractionMode = "HYBRID";
      if (req.body.extraction_mode) {
        const modeCandidate = String(req.body.extraction_mode).trim().toUpperCase();
        if (
          modeCandidate === "BASELINE" ||
          modeCandidate === "BASELINE_NORM" ||
          modeCandidate === "HYBRID"
        ) {
          extractionMode = modeCandidate;
        }
      }

      // 2. Jalankan OCR Tesseract.js (menggunakan mode "AUTO" jika pengguna belum menentukan jenis dokumen)
      const extractedText = await recognizeDocumentText(
        req.file.path,
        manualType ?? "AUTO"
      );

      // 3. Jalankan Klasifikasi Dokumen Otomatis berbasis konten teks dan pola fitur
      const classification = classifyDocumentText(extractedText);

      // Jika pengguna belum memilih jenis secara manual dan keyakinan klasifikasi < 70% (needs_manual_selection = true),
      // hentikan ekstraksi otomatis dan minta konfirmasi pemilihan jenis dokumen dari pengguna
      const requiresManualSelection =
        !manualType && classification.needs_manual_selection;

      const effectiveType: SupportedDocumentType | null = manualType
        ? manualType
        : classification.needs_manual_selection
        ? null
        : classification.predicted_type;

      // 4. Jalankan Hybrid Information Extraction (HIE) atau Baseline hanya jika tipe dokumen telah pasti/terkonfirmasi
      const extractedData = effectiveType
        ? extractDocumentInformation(
            extractedText,
            effectiveType,
            extractionMode
          )
        : null;

      // 5. Kembalikan respons sesuai format spesifikasi API
      res.status(200).json({
        success: true,
        message: requiresManualSelection
          ? "Tingkat keyakinan klasifikasi dokumen rendah (< 70%). Silakan pilih jenis dokumen secara manual."
          : "Dokumen berhasil diklasifikasikan dan diekstraksi.",
        data: {
          originalName: req.file.originalname,
          classification: {
            predicted_type: classification.predicted_type,
            confidence_score: classification.confidence_score,
            needs_manual_selection: classification.needs_manual_selection,
            scores: classification.scores,
          },
          effective_type: effectiveType,
          extraction_mode: extractionMode,
          extractedText,
          extractedData,
          structuredData: extractedData, // Kompatibilitas ke belakang
        },
      });
    } catch (error) {
      console.error("[OCR] Proses OCR atau ekstraksi gagal:", error);

      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: "Gagal membaca teks gambar atau mengekstraksi informasi.",
        });
      }
    } finally {
      // Privasi & Keamanan: Gambar sementara wajib langsung dihapus dari disk
      await fs.unlink(req.file.path).catch(() => undefined);
    }
  });
});

export default router;
