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

type PreprocessMode = "standard" | "clahe" | "dark_clahe" | "red_clahe";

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
    /\b\d{2}[.\s,-]?\d{2}[.\s,-]?\d{3}[.\s,-]?\d{3}[.\s,-]?\d{3}[-.,\s]?\d{4}[.\s,-]?\d\b/, // NOP 18 digit
    /\b[A-Z]{1,2}\s+\d{1,4}\s+[A-Z]{1,3}\b/, // Plat nomor
    /\b\d{16}\b/, // NIK 16 digit
  ];
  const idHits = idPatterns.filter((rx) => rx.test(clean)).length;

  const tokens = clean.split(/\s+/).filter(Boolean);
  const meaningfulWords = tokens.filter((t) => /^[A-Za-z0-9.,:/-]{3,}$/.test(t) && /[A-Za-z0-9]{3,}/.test(t)).length;
  const singleCharNoise = tokens.filter((t) => t.length <= 2 && !/^\d{1,2}$/.test(t)).length;

  const hasExplicitLifetimeMarker =
    /SEUMUR\s+HIDUP/i.test(clean) ||
    (/STATUS\s+PERKAWINAN/i.test(clean) && /KEWARGANEGARAAN/i.test(clean));

  const score =
    Math.min(meaningfulWords, 80) * 4 +
    domainHits * 80 +
    Math.min(dateMatches.length, 3) * 55 +
    idHits * 65 +
    Math.min(20, Math.floor(clean.length / 20)) -
    Math.min(120, singleCharNoise * 2);

  // Tahap cukup jika ada kata bermakna, ciri kuat dokumen, dan indikator tanggal/ID/KTP
  const isSufficient =
    meaningfulWords >= 10 &&
    domainHits >= 1 &&
    (hasDateLike || hasExplicitLifetimeMarker) &&
    (domainHits >= 2 || idHits >= 1 || hasExplicitLifetimeMarker);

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
  rotateDeg: 0 | 90 | 180 | 270,
  mode: PreprocessMode = "standard"
): Promise<void> {
  let pipeline = sharp(uprightBuffer);
  if (rotateDeg !== 0) {
    pipeline = pipeline.rotate(rotateDeg);
  }
  pipeline = pipeline.resize({
    width: 2400,
    height: 2400,
    fit: "inside",
    withoutEnlargement: false,
  });

  if (mode === "red_clahe") {
    pipeline = pipeline
      .extractChannel("red")
      .clahe({ width: 64, height: 64, maxSlope: 3 })
      .normalize()
      .sharpen();
  } else if (mode === "dark_clahe") {
    pipeline = pipeline
      .grayscale()
      .gamma(1.9)
      .clahe({ width: 48, height: 48, maxSlope: 4 })
      .normalize()
      .sharpen();
  } else if (mode === "clahe") {
    pipeline = pipeline
      .grayscale()
      .clahe({ width: 64, height: 64, maxSlope: 3 })
      .normalize()
      .sharpen();
  } else {
    pipeline = pipeline.grayscale().normalize().sharpen();
  }

  await pipeline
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
    // 1. Auto-orientasi EXIF & estimasi kecerahan rata-rata (<5 ms)
    const uprightBuffer = await sharp(imagePath).rotate().toBuffer();
    const [uprightMeta, imgStats] = await Promise.all([
      sharp(uprightBuffer).metadata(),
      sharp(uprightBuffer).stats(),
    ]);
    const isPortraitPhoto = Boolean(
      uprightMeta.width && uprightMeta.height && uprightMeta.height > uprightMeta.width
    );
    const meanLuma = imgStats.channels[0]?.mean ?? 128;
    const isVeryDarkPhoto = meanLuma < 60;
    const stage1Mode: PreprocessMode = isVeryDarkPhoto ? "dark_clahe" : "standard";
    const claheMode: PreprocessMode = isVeryDarkPhoto ? "dark_clahe" : "clahe";

    const processed0Path = makeTempPath("deg0");
    await buildPreprocessedVariant(uprightBuffer, processed0Path, 0, stage1Mode);

    console.log(
      `[OCR] Preprocessing gambar (2400px, mode=${stage1Mode}, luma=${Math.round(meanLuma)}, pad 30px) selesai.`
    );

    // 2. Lokasi folder model OCR
    const langPath = getOcrLangPath();
    const hasLocalUncompressed =
      Boolean(langPath) &&
      fsSync.existsSync(path.join(langPath!, "ind.traineddata")) &&
      fsSync.existsSync(path.join(langPath!, "eng.traineddata"));

    // 3. Inisialisasi Tesseract Worker
    // Nonaktifkan cache cwd/gzip ketika file .traineddata lokal tersedia agar model hasil latih/terbaru selalu dipakai.
    const worker = await createWorker("ind+eng", 1, {
      langPath,
      ...(hasLocalUncompressed ? { gzip: false, cacheMethod: "none" } : {}),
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
      let bestRotation: 0 | 90 | 180 | 270 = 0;

      if (bestEval.isSufficient) {
        console.log("[OCR] Pembacaan tahap 1 memadai. Panjang karakter:", bestText.length);
        return bestText;
      }

      // 5. Tahap 2: PSM.SINGLE_BLOCK + CLAHE adaptif (0 derajat) untuk tabel rapat / dokumen silau
      console.log(
        `[OCR] Tahap 1 belum memadai (kata=${bestEval.meaningfulWords}, domain=${bestEval.domainHits}, tgl=${bestEval.hasDateLike}), beralih ke PSM.SINGLE_BLOCK (${claheMode})...`
      );
      const processedClahe0Path = makeTempPath(`deg0-${claheMode}`);
      await buildPreprocessedVariant(uprightBuffer, processedClahe0Path, 0, claheMode);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const pass2 = await worker.recognize(processedClahe0Path);
      const pass2Text = pass2.data.text.trim();
      const pass2Eval = scoreOcrTextAdequacy(pass2Text);
      if (pass2Eval.score > bestEval.score) {
        bestText = pass2Text;
        bestEval = pass2Eval;
      }

      if (bestEval.isSufficient) {
        console.log(
          `[OCR] Pembacaan multi-PSM + CLAHE selesai. Dipilih SINGLE_BLOCK (panjang: ${bestText.length}).`
        );
        return bestText;
      }

      // 6. Tahap 3 (Fallback Orientasi): Uji 270°, 90°, dan 180° dengan CLAHE adaptif
      if (isPortraitPhoto || !bestEval.hasDateLike || bestEval.domainHits <= 1) {
        const rotations: (270 | 90 | 180)[] = [270, 90, 180];
        for (const rot of rotations) {
          const rotPath = makeTempPath(`deg${rot}`);
          await buildPreprocessedVariant(uprightBuffer, rotPath, rot, "clahe");

          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const rotRes = await worker.recognize(rotPath);
          const rotText = rotRes.data.text.trim();
          const rotEval = scoreOcrTextAdequacy(rotText);
          if (rotEval.score > bestEval.score) {
            bestText = rotText;
            bestEval = rotEval;
            bestRotation = rot;
            console.log(
              `[OCR] Fallback rotasi ${rot}° menghasilkan teks lebih baik (kata=${rotEval.meaningfulWords}, domain=${rotEval.domainHits}, tgl=${rotEval.hasDateLike}).`
            );
          }

          if (bestEval.isSufficient) {
            return bestText;
          }
        }
      }

      // 7. Tahap 4 (Darurat Silau / Kartu Berpola Biru): Ekstraksi kanal merah + CLAHE
      if (!bestEval.isSufficient && (bestEval.domainHits <= 1 && bestEval.meaningfulWords < 28)) {
        const redPath = makeTempPath(`deg${bestRotation}-red`);
        await buildPreprocessedVariant(uprightBuffer, redPath, bestRotation, "red_clahe");
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        const redRes = await worker.recognize(redPath);
        const redText = redRes.data.text.trim();
        const redEval = scoreOcrTextAdequacy(redText);
        if (
          redEval.score > bestEval.score &&
          (redEval.domainHits > bestEval.domainHits || redText.length >= bestText.length)
        ) {
          bestText = redText;
          bestEval = redEval;
          console.log(
            `[OCR] Pemulihan kanal merah (${bestRotation}°) meningkatkan skor ke ${redEval.score} (domain=${redEval.domainHits}).`
          );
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
