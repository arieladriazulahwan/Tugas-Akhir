import { createWorker, PSM } from "tesseract.js";
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs/promises";
import fsSync from "node:fs";

export type SupportedDocumentType = "SIM" | "KTP" | "STNK";
export type OcrScanMode = SupportedDocumentType | "AUTO";

/**
 * Mencari direktori model OCR / traineddata yang dilatih.
 * Prioritas pencarian:
 * 1. Environment variable `OCR_LANG_PATH`
 * 2. Folder `../OCR` (folder utama OCR hasil latih di root proyek)
 * 3. Folder `../OCR/models`
 * 4. Folder `ocr` di dalam Backend
 * 5. Folder saat ini (Backend root)
 */
export function getOcrLangPath(): string | undefined {
  const candidatePaths = [
    process.env.OCR_LANG_PATH,
    path.resolve(process.cwd(), "../OCR"),
    path.resolve(process.cwd(), "../OCR/models"),
    path.resolve(__dirname, "../../../OCR"),
    path.resolve(__dirname, "../../../OCR/models"),
    path.resolve(process.cwd(), "ocr"),
    process.cwd(),
  ].filter(Boolean) as string[];

  for (const dir of candidatePaths) {
    try {
      if (fsSync.existsSync(dir)) {
        const files = fsSync.readdirSync(dir);
        if (files.some((f) => f.endsWith(".traineddata"))) {
          console.log(`[OCR] Memuat model OCR/traineddata dari: ${dir}`);
          return dir;
        }
      }
    } catch {
      // Lanjutkan pencarian jika direktori tidak dapat dibaca
    }
  }

  return undefined;
}

export async function recognizeDocumentText(
  imagePath: string,
  documentType: OcrScanMode = "AUTO"
): Promise<string> {
  console.log(`[OCR] Menyiapkan gambar (mode: ${documentType})...`);

  const processedImagePath = path.join(
    path.dirname(imagePath),
    `processed-${path.basename(imagePath)}-${Date.now()}.png`
  );

  try {
    // 1. Prapemrosesan Citra dengan Sharp
    await sharp(imagePath)
      .rotate()
      .resize({
        width: 2400,
        withoutEnlargement: false,
      })
      .grayscale()
      .normalize()
      .sharpen()
      .png()
      .toFile(processedImagePath);

    console.log("[OCR] Preprocessing gambar selesai.");

    // 2. Tentukan lokasi folder model OCR hasil pelatihan
    const langPath = getOcrLangPath();

    // 3. Inisialisasi Tesseract Worker
    const worker = await createWorker("ind+eng", 1, {
      langPath,
      logger: (message) => {
        if (message.status === "recognizing text") {
          console.log(
            `[OCR] Pengenalan teks: ${Math.round(
              message.progress * 100
            )}%`
          );
        }
      },
    });

    try {
      const pageMode =
        documentType === "AUTO"
          ? PSM.AUTO
          : documentType === "KTP" || documentType === "STNK"
          ? PSM.SPARSE_TEXT
          : PSM.SINGLE_BLOCK;

      await worker.setParameters({
        tessedit_pageseg_mode: pageMode,
      });

      console.log(`[OCR] Mulai mengenali teks (mode: ${documentType})...`);

      const result = await worker.recognize(processedImagePath);
      const extractedText = result.data.text.trim();

      console.log("[OCR] Pengenalan teks selesai. Panjang karakter:", extractedText.length);
      return extractedText;
    } finally {
      // Pastikan worker ditutup agar tidak membebani memori server
      await worker.terminate();
    }
  } finally {
    // Pastikan gambar sementara dihapus demi privasi & kebersihan disk
    await fs.unlink(processedImagePath).catch(() => undefined);
  }
}
