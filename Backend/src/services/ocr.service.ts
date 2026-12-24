import { createWorker, PSM } from "tesseract.js";
import sharp from "sharp";
import path from "node:path";
import fs from "node:fs/promises";
import fsSync from "node:fs";

export type SupportedDocumentType = "SIM" | "STNK" | "PBB";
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

/**
 * Menilai ketercukupan hasil pembacaan OCR untuk menentukan apakah mode tata letak
 * bertingkat perlu beralih dari sparse text (PSM 11) ke single block (PSM 6).
 */
function scoreOcrTextAdequacy(text: string): { score: number; isSufficient: boolean } {
  const clean = text.trim();
  if (clean.length === 0) return { score: 0, isSufficient: false };

  const hasDateLike =
    /\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b|\b\d{1,2}\s+[A-Z]{3,9}\s+\d{4}\b|\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/i.test(
      clean
    );
  const hasDomainKeywords =
    /SIM|STNK|SPPT|PBB|NOP|REGISTRASI|MENGEMUDI|BERLAKU|JATUH\s+TEMPO|NIK|KTP|SEUMUR\s+HIDUP/i.test(
      clean
    );
  const alphaNumTokens = (clean.match(/[A-Za-z0-9]{2,}/g) ?? []).length;

  const score =
    Math.min(clean.length, 400) * 0.25 +
    alphaNumTokens * 3 +
    (hasDateLike ? 35 : 0) +
    (hasDomainKeywords ? 35 : 0);

  const isSufficient = clean.length >= 60 && alphaNumTokens >= 8 && (hasDateLike || hasDomainKeywords);
  return { score, isSufficient };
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
    // 1. Prapemrosesan Citra Sharp (Sesuai Bab II & III Proposal Revisi):
    //    - Pelurusan orientasi foto otomatis (.rotate())
    //    - Penyeragaman ukuran lebar ke 2.400 piksel
    //    - Konversi ke derajat keabuan (grayscale), pemerataan kontras (normalize), penajaman (sharpen)
    //    - Penambahan bingkai tepi putih (border padding 30 piksel) untuk menjaga keutuhan karakter tepi
    await sharp(imagePath)
      .rotate()
      .resize({
        width: 2400,
        withoutEnlargement: false,
      })
      .grayscale()
      .normalize()
      .sharpen()
      .extend({
        top: 30,
        bottom: 30,
        left: 30,
        right: 30,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      })
      .png()
      .toFile(processedImagePath);

    console.log("[OCR] Preprocessing gambar (2400px + border padding 30px) selesai.");

    // 2. Tentukan lokasi folder model OCR
    const langPath = getOcrLangPath();

    // 3. Inisialisasi Tesseract Worker
    const worker = await createWorker("ind+eng", 1, {
      langPath,
      logger: (message) => {
        if (message.status === "recognizing text") {
          console.log(`[OCR] Pengenalan teks: ${Math.round(message.progress * 100)}%`);
        }
      },
    });

    try {
      // 4. Pemilihan Mode Tata Letak Halaman Bertingkat (Multi-PSM):
      //    Tahap 1 menggunakan sparse text (PSM 11), dan otomatis beralih ke single block (PSM 6)
      //    apabila keluaran pembacaan masih belum memadai.
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      console.log(`[OCR] Membaca teks tahap 1 (PSM.SPARSE_TEXT, mode: ${documentType})...`);
      const primaryResult = await worker.recognize(processedImagePath);
      const primaryText = primaryResult.data.text.trim();
      const primaryEval = scoreOcrTextAdequacy(primaryText);

      if (primaryEval.isSufficient) {
        console.log("[OCR] Pembacaan tahap 1 memadai. Panjang karakter:", primaryText.length);
        return primaryText;
      }

      console.log(
        `[OCR] Keluaran tahap 1 belum memadai (panjang=${primaryText.length}), beralih ke PSM.SINGLE_BLOCK...`
      );
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const fallbackResult = await worker.recognize(processedImagePath);
      const fallbackText = fallbackResult.data.text.trim();
      const fallbackEval = scoreOcrTextAdequacy(fallbackText);

      const selectedText =
        fallbackEval.score >= primaryEval.score ? fallbackText : primaryText;

      console.log(
        `[OCR] Pembacaan multi-PSM selesai. Dipilih ${
          fallbackEval.score >= primaryEval.score ? "SINGLE_BLOCK" : "SPARSE_TEXT"
        } (panjang: ${selectedText.length}).`
      );
      return selectedText;
    } finally {
      await worker.terminate();
    }
  } finally {
    // Pastikan gambar hasil preprocessing dihapus demi privasi & kebersihan disk
    await fs.unlink(processedImagePath).catch(() => undefined);
  }
}
