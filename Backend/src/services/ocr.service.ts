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

interface TextAdequacyEvaluation {
  score: number;
  isSufficient: boolean;
  meaningfulWords: number;
  domainHits: number;
  hasDateLike: boolean;
}

/**
 * Menilai kualitas & ketercukupan keluaran OCR agar noise titik/spesies latar dokumen tidak
 * menghentikan pencarian PSM/rotasi terlalu dini, sementara dokumen bersih tetap selesai 1 pass.
 */
function scoreOcrTextAdequacy(text: string): TextAdequacyEvaluation {
  const clean = text.trim();
  if (clean.length === 0) {
    return {
      score: 0,
      isSufficient: false,
      meaningfulWords: 0,
      domainHits: 0,
      hasDateLike: false,
    };
  }

  // Filter tanggal-jam kamera (mis. 2026.12.24 20:31) dari indikator tanggal dokumen
  const withoutCamWatermark = clean.replace(/\b20\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2}\b/g, " ");

  const dateMatches =
    withoutCamWatermark.match(
      /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{1,2}\s+[A-Z]{3,9}(?:\s*\/\s*[A-Z]{3,9})?\s+\d{4}|\d{4}[./-]\d{1,2}[./-]\d{1,2})\b/gi
    ) ?? [];
  const hasDateLike = dateMatches.length > 0;

  const domainPatterns = [
    /\bSIM\b|SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICEN[CS]E/i,
    /\bSTNK\b|\bSKPD\b|NOMOR\s+KENDARAAN|KETETAPAN\s+PAJAK|REGISTRASI|NRKB/i,
    /\bSPPT\b|\bPBB\b|\bNOP\b|PEMBERITAHUAN\s+PAJAK|WAJIB\s+PAJAK|OBJEK\s+PAJAK/i,
    /BERLAKU\s*(?:SAMPAI|HINGGA|S\s*\/\s*D)|JATUH\s*TEMPO|PKB\s+TERAKHIR/i,
    /KARTU\s+TANDA\s+PENDUDUK|SEUMUR\s+HIDUP|STATUS\s+PERKAWINAN|KEWARGANEGARAAN/i,
  ];
  const domainHits = domainPatterns.filter((rx) => rx.test(clean)).length;

  const idPatterns = [
    /\b\d{4}-\d{4}-\d{6}\b/, // Nomor SIM
    /\b\d{2}[.\s-]?\d{2}[.\s-]?\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[-.\s]?\d{4}[.\s-]?\d\b/, // NOP 18 digit
    /\b[A-Z]{1,2}\s+\d{1,4}\s+[A-Z]{1,3}\b/, // Plat nomor
    /\b\d{16}\b/, // NIK 16 digit
  ];
  const idHits = idPatterns.filter((rx) => rx.test(clean)).length;

  const tokens = clean.split(/\s+/).filter(Boolean);
  const meaningfulWords = tokens.filter((t) => /[A-Za-z0-9]{3,}/.test(t)).length;
  const singleCharNoise = tokens.filter((t) => t.length <= 2 && !/^\d{1,2}$/.test(t)).length;

  const hasExplicitLifetimeMarker =
    /SEUMUR\s+HIDUP/i.test(clean) ||
    (/STATUS\s+PERKAWINAN/i.test(clean) && /KEWARGANEGARAAN/i.test(clean));

  const score =
    Math.min(meaningfulWords, 120) * 5 +
    domainHits * 35 +
    Math.min(dateMatches.length, 3) * 50 +
    idHits * 45 -
    Math.min(90, singleCharNoise * 2);

  // Tahap 1 cukup jika ada kata bermakna, ciri dokumen sasaran/KTP, serta tanggal atau penanda KTP
  const isSufficient =
    meaningfulWords >= 6 &&
    domainHits >= 1 &&
    (hasDateLike || hasExplicitLifetimeMarker);

  return {
    score,
    isSufficient,
    meaningfulWords,
    domainHits,
    hasDateLike,
  };
}

async function buildPreprocessedVariant(
  uprightBuffer: Buffer,
  outPath: string,
  rotateDeg: 0 | 90 | 270
): Promise<void> {
  let pipeline = sharp(uprightBuffer);
  if (rotateDeg !== 0) {
    pipeline = pipeline.rotate(rotateDeg);
  }
  await pipeline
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
    .toFile(outPath);
}

export async function recognizeDocumentText(
  imagePath: string,
  documentType: OcrScanMode = "AUTO"
): Promise<string> {
  console.log(`[OCR] Menyiapkan gambar (mode: ${documentType})...`);

  const tempPaths: string[] = [];
  const makeTempPath = (tag: string) => {
    const p = path.join(
      path.dirname(imagePath),
      `processed-${tag}-${path.basename(imagePath)}-${Date.now()}.png`
    );
    tempPaths.push(p);
    return p;
  };

  try {
    // 1. Auto-orientasi EXIF terlebih dahulu ke buffer, lalu terapkan preprocessing 0 derajat
    //    (resize 2400px, grayscale, normalize, sharpen, white border padding 30px)
    const uprightBuffer = await sharp(imagePath).rotate().toBuffer();
    const uprightMeta = await sharp(uprightBuffer).metadata();
    const isPortraitPhoto =
      Boolean(uprightMeta.width && uprightMeta.height && uprightMeta.height > uprightMeta.width);

    const processed0Path = makeTempPath("deg0");
    await buildPreprocessedVariant(uprightBuffer, processed0Path, 0);

    console.log("[OCR] Preprocessing gambar (2400px + border padding 30px) selesai.");

    // 2. Lokasi folder model OCR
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
      // 4. Tahap 1: PSM.SPARSE_TEXT (0 derajat)
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      console.log(`[OCR] Membaca teks tahap 1 (PSM.SPARSE_TEXT, mode: ${documentType})...`);
      const pass1 = await worker.recognize(processed0Path);
      let bestText = pass1.data.text.trim();
      let bestEval = scoreOcrTextAdequacy(bestText);

      if (bestEval.isSufficient) {
        console.log("[OCR] Pembacaan tahap 1 memadai. Panjang karakter:", bestText.length);
        return bestText;
      }

      // 5. Tahap 2: PSM.SINGLE_BLOCK (0 derajat) bila tahap 1 belum memadai
      console.log(
        `[OCR] Keluaran tahap 1 belum memadai (kata=${bestEval.meaningfulWords}, tgl=${bestEval.hasDateLike}), beralih ke PSM.SINGLE_BLOCK...`
      );
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const pass2 = await worker.recognize(processed0Path);
      const pass2Text = pass2.data.text.trim();
      const pass2Eval = scoreOcrTextAdequacy(pass2Text);
      if (pass2Eval.score > bestEval.score) {
        bestText = pass2Text;
        bestEval = pass2Eval;
      }

      if (bestEval.isSufficient) {
        console.log(
          `[OCR] Pembacaan multi-PSM selesai. Dipilih SINGLE_BLOCK (panjang: ${bestText.length}).`
        );
        return bestText;
      }

      // 6. Tahap 3 (Fallback Orientasi): Untuk foto dokumen vertikal/terputar 90°/270° tanpa tag EXIF
      //    (seperti foto potret STNK / SKPD), uji orientasi 270° lalu 90° bila pembacaan 0° belum memadai.
      if (isPortraitPhoto || (!bestEval.hasDateLike && bestEval.domainHits <= 1)) {
        const rotations: (270 | 90)[] = [270, 90];
        for (const rot of rotations) {
          const rotPath = makeTempPath(`deg${rot}`);
          await buildPreprocessedVariant(uprightBuffer, rotPath, rot);

          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const rotRes = await worker.recognize(rotPath);
          const rotText = rotRes.data.text.trim();
          const rotEval = scoreOcrTextAdequacy(rotText);
          if (rotEval.score > bestEval.score) {
            bestText = rotText;
            bestEval = rotEval;
            console.log(
              `[OCR] Fallback rotasi ${rot}° menghasilkan teks lebih baik (kata=${rotEval.meaningfulWords}, tgl=${rotEval.hasDateLike}).`
            );
          }

          if (bestEval.isSufficient) {
            return bestText;
          }
        }
      }

      console.log(`[OCR] Pembacaan selesai dengan skor terbaik ${bestEval.score} (panjang: ${bestText.length}).`);
      return bestText;
    } finally {
      await worker.terminate();
    }
  } finally {
    await Promise.all(tempPaths.map((p) => fs.unlink(p).catch(() => undefined)));
  }
}
