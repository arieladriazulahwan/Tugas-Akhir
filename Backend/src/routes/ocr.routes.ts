import { Router, Request, Response } from "express";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import {
  recognizeDocumentText,
  SupportedDocumentType,
} from "../services/ocr.service";
import {
  classifyDateRoles,
  classifyDocumentText,
  detectLifetimeDocument,
} from "../services/classification.service";
import {
  extractDocumentInformation,
  ExtractionMode,
  redactSensitiveRawText,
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
      let manualType: SupportedDocumentType | null = null;
      if (req.body.document_type) {
        const candidate = String(req.body.document_type).trim().toUpperCase();
        if (["SIM", "STNK", "PBB"].includes(candidate)) {
          manualType = candidate as SupportedDocumentType;
        }
      }

      let extractionMode: ExtractionMode = "HYBRID";
      if (req.body.extraction_mode) {
        const modeCandidate = String(req.body.extraction_mode)
          .trim()
          .toUpperCase();
        if (
          modeCandidate === "BASELINE" ||
          modeCandidate === "BASELINE_NORM" ||
          modeCandidate === "HYBRID"
        ) {
          extractionMode = modeCandidate;
        }
      }

      // 1. Jalankan prapemrosesan Sharp + Tesseract OCR (multi-PSM bertingkat)
      const extractedText = await recognizeDocumentText(
        req.file.path,
        manualType ?? "AUTO"
      );

      // 2. Pemeriksaan dokumen berlaku seumur hidup (KTP-el / SEUMUR HIDUP) -> Penolakan ramah
      //    Sesuai Batasan Masalah #1 & Alur Sistem Gambar 5 Proposal Revisi
      const lifetimeCheck = detectLifetimeDocument(extractedText);
      if (!manualType && lifetimeCheck.is_lifetime_document) {
        res.status(200).json({
          success: true,
          out_of_scope: true,
          message: lifetimeCheck.message,
          data: {
            originalName: req.file.originalname,
            out_of_scope: true,
            rejected_reason: "LIFETIME_DOCUMENT",
            detected_lifetime_type: lifetimeCheck.detected_type,
            matched_markers: lifetimeCheck.matched_markers,
            classification: null,
            date_role_classification: null,
            effective_type: null,
            extraction_mode: extractionMode,
            extractedText: redactSensitiveRawText(extractedText),
            extractedData: null,
            structuredData: null,
          },
        });
        return;
      }

      // 3. Jalankan Klasifikasi Dokumen (SIM, STNK, PBB) & Klasifikasi Peran Tanggal (4 Kelas)
      const classification = classifyDocumentText(extractedText);

      const requiresManualSelection =
        !manualType && classification.needs_manual_selection;

      const effectiveType: SupportedDocumentType | null = manualType
        ? manualType
        : classification.needs_manual_selection
        ? null
        : classification.predicted_type;

      const dateRoleClassification = classifyDateRoles(
        extractedText,
        effectiveType ?? undefined
      );

      // 4. Jalankan Ekstraksi Informasi Hibrida Dual-Metric (HIE) atau Baseline
      const extractedData = effectiveType
        ? extractDocumentInformation(
            extractedText,
            effectiveType,
            extractionMode
          )
        : null;

      res.status(200).json({
        success: true,
        out_of_scope: false,
        message: requiresManualSelection
          ? "Tingkat keyakinan klasifikasi dokumen atau peran tanggal rendah (< 70%). Silakan pilih jenis dokumen dan periksa tanggal secara manual."
          : "Dokumen berhasil diklasifikasikan dan diekstraksi.",
        data: {
          originalName: req.file.originalname,
          out_of_scope: false,
          classification: {
            predicted_type: classification.predicted_type,
            confidence_score: classification.confidence_score,
            needs_manual_selection: classification.needs_manual_selection,
            scores: classification.scores,
          },
          date_role_classification: dateRoleClassification,
          effective_type: effectiveType,
          extraction_mode: extractionMode,
          extractedText,
          extractedData,
          structuredData: extractedData,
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
      // Privasi & UU PDP: Gambar sementara wajib langsung dihapus dari disk sesaat setelah dibaca
      await fs.unlink(req.file.path).catch(() => undefined);
    }
  });
});

export default router;
