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
  hasExpiryCueWithDate: boolean;
}

type PreprocessMode = "standard" | "clahe" | "dark_clahe" | "linear_clahe" | "red_clahe";

/**
 * Mencari bounding-box dokumen/lembar terang di atas latar berpola/gelap (mis. taplak meja)
 * dengan menghitung kerapatan baris/kolom piksel dokumen agar ukuran raster optimal saat di-OCR.
 */
async function detectForegroundDocumentBox(
  buf: Buffer
): Promise<{ left: number; top: number; width: number; height: number } | null> {
  const { data, info } = await sharp(buf)
    .grayscale()
    .resize({ width: 160, height: 160, fit: "inside" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const meta = await sharp(buf).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  if (!W || !H) return null;

  const sorted = Array.from(data).sort((a, b) => a - b);
  const p65 = sorted[Math.floor(sorted.length * 0.65)] ?? 128;
  const thresh = Math.max(55, Math.min(130, p65 - 10));

  const rowCounts = new Array<number>(h).fill(0);
  const colCounts = new Array<number>(w).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] >= thresh) {
        rowCounts[y] += 1;
        colCounts[x] += 1;
      }
    }
  }

  const minCol = Math.max(4, Math.floor(h * 0.12));
  const minRow = Math.max(4, Math.floor(w * 0.12));
  const x1 = colCounts.findIndex((c) => c >= minCol);
  const x2Rev = [...colCounts].reverse().findIndex((c) => c >= minCol);
  const y1 = rowCounts.findIndex((r) => r >= minRow);
  const y2Rev = [...rowCounts].reverse().findIndex((r) => r >= minRow);
  if (x1 < 0 || y1 < 0 || x2Rev < 0 || y2Rev < 0) return null;

  const x2 = colCounts.length - 1 - x2Rev;
  const y2 = rowCounts.length - 1 - y2Rev;
  if (x2 <= x1 || y2 <= y1) return null;

  const fracArea = ((x2 - x1) / w) * ((y2 - y1) / h);
  if (fracArea > 0.85 || fracArea < 0.15) return null;

  const padX = Math.round(W * 0.02);
  const padY = Math.round(H * 0.02);
  const left = Math.max(0, Math.floor((x1 / w) * W) - padX);
  const top = Math.max(0, Math.floor((y1 / h) * H) - padY);
  const right = Math.min(W, Math.ceil(((x2 + 1) / w) * W) + padX);
  const bottom = Math.min(H, Math.ceil(((y2 + 1) / h) * H) + padY);
  if (right - left < 120 || bottom - top < 120) return null;
  return { left, top, width: right - left, height: bottom - top };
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
      hasExpiryCueWithDate: false,
    };
  }

  // Filter tanggal-jam kamera (mis. 2026.12.24 20:31) dari indikator tanggal dokumen
  const withoutCamWatermark = clean.replace(/\b20\d{2}\.\d{2}\.\d{2}\s+\d{2}:\d{2}\b/g, " ");

  const dateMatches =
    withoutCamWatermark.match(
      /\b(?:\d{1,2}[ \t]*[./-][ \t]*\d{1,2}[ \t]*[./-][ \t]*\d{4}|\d{1,2}\s+[A-Z]{3,9}(?:\s*\/\s*[A-Z]{3,9})?\s+\d{4}|\d{4}[ \t]*[./-][ \t]*\d{1,2}[ \t]*[./-][ \t]*\d{1,2})\b/gi
    ) ?? [];
  const hasDateLike = dateMatches.length > 0;

  const hasExpiryCueWithDate =
    /(?:BERLAKU(?:\s*(?:SAMPAI|HINGGA|S\s*\/\s*D))?|JATUH\s*TEMPO|VALID\s*(?:UNTIL|THROUGH)|DATE\s+OF\s+EXPIRE?|MASA\s*BERLAKU)[\s\S]{0,80}\b(?:19|20)\d{2}\b/i.test(
      withoutCamWatermark
    ) ||
    ((/SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICEN[CS]E|\b\d{4}-\d{4}-\d{6}\b/i.test(clean)) &&
      dateMatches.some((d) => /202[4-9]|203\d/.test(d)));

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
    Math.min(meaningfulWords, 55) * 4 +
    domainHits * 80 +
    Math.min(dateMatches.length, 3) * 55 +
    (hasExpiryCueWithDate ? 160 : 0) +
    idHits * 65 +
    Math.min(20, Math.floor(clean.length / 20)) -
    Math.min(120, singleCharNoise * 2);

  // Tahap cukup jika ada kata bermakna, ciri kuat dokumen, dan tanggal berlaku/jatuh tempo atau penanda KTP
  const isSufficient =
    meaningfulWords >= 10 &&
    domainHits >= 1 &&
    (hasExpiryCueWithDate || hasExplicitLifetimeMarker) &&
    (domainHits >= 2 || idHits >= 1 || hasExplicitLifetimeMarker);

  return {
    score,
    isSufficient,
    meaningfulWords,
    domainHits,
    hasDateLike,
    hasExpiryCueWithDate,
  };
}

async function buildPreprocessedVariant(
  uprightBuffer: Buffer,
  outPath: string,
  rotateDeg: 0 | 90 | 180 | 270,
  mode: PreprocessMode = "standard",
  meanLuma: number = 128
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
    // Penguatan eksposur linear tanpa normalize() agar kilau flash tidak menahan teks kartu tetap redup
    const gain = meanLuma < 50 ? 2.8 : meanLuma < 95 ? 2.35 : 1.7;
    pipeline = pipeline
      .grayscale()
      .linear(gain, 0)
      .clahe({ width: 48, height: 48, maxSlope: 4 })
      .sharpen();
  } else if (mode === "linear_clahe") {
    pipeline = pipeline
      .grayscale()
      .clahe({ width: 64, height: 64, maxSlope: 3 })
      .linear(1.35, -35)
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
    await buildPreprocessedVariant(uprightBuffer, processed0Path, 0, stage1Mode, meanLuma);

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
        `[OCR] Tahap 1 belum memadai (kata=${bestEval.meaningfulWords}, domain=${bestEval.domainHits}, exp=${bestEval.hasExpiryCueWithDate}), beralih ke PSM.SINGLE_BLOCK (${claheMode})...`
      );
      const processedClahe0Path = makeTempPath(`deg0-${claheMode}`);
      await buildPreprocessedVariant(uprightBuffer, processedClahe0Path, 0, claheMode, meanLuma);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
      const pass2 = await worker.recognize(processedClahe0Path);
      const pass2Text = pass2.data.text.trim();
      const pass2Eval = scoreOcrTextAdequacy(pass2Text);
      if (isBetterOcrCandidate(pass2Eval, bestEval)) {
        bestText = pass2Text;
        bestEval = pass2Eval;
      }

      if (bestEval.isSufficient) {
        console.log(
          `[OCR] Pembacaan multi-PSM + CLAHE selesai. Dipilih SINGLE_BLOCK (panjang: ${bestText.length}).`
        );
        return bestText;
      }

      // 5b. Tahap 2b: Pemulihan foto redup/silau (gain linear + CLAHE) ketika dokumen terdeteksi di 0° namun tanggal berlaku belum terbaca
      if (!bestEval.hasExpiryCueWithDate && meanLuma < 115 && claheMode !== "dark_clahe") {
        const darkPath = makeTempPath("deg0-darkgain");
        await buildPreprocessedVariant(uprightBuffer, darkPath, 0, "dark_clahe", meanLuma);
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        const darkRes = await worker.recognize(darkPath);
        const darkText = darkRes.data.text.trim();
        const darkEval = scoreOcrTextAdequacy(darkText);
        if (isBetterOcrCandidate(darkEval, bestEval)) {
          bestText = darkText;
          bestEval = darkEval;
          console.log(
            `[OCR] Penguatan eksposur linear meningkatkan skor ke ${darkEval.score} (exp=${darkEval.hasExpiryCueWithDate}).`
          );
        }
        if (bestEval.isSufficient) return bestText;
      }

      // 6. Tahap 3 (Fallback Orientasi): Uji 270°, 90°, dan 180° dengan CLAHE adaptif bila orientasi 0° belum memadai
      if (isPortraitPhoto || !bestEval.hasDateLike || bestEval.domainHits <= 1) {
        const rotations: (270 | 90 | 180)[] = [270, 90, 180];
        for (const rot of rotations) {
          const rotPath = makeTempPath(`deg${rot}`);
          await buildPreprocessedVariant(uprightBuffer, rotPath, rot, "clahe", meanLuma);

          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const rotRes = await worker.recognize(rotPath);
          const rotText = rotRes.data.text.trim();
          const rotEval = scoreOcrTextAdequacy(rotText);
          if (isBetterOcrCandidate(rotEval, bestEval)) {
            bestText = rotText;
            bestEval = rotEval;
            bestRotation = rot;
            console.log(
              `[OCR] Fallback rotasi ${rot}° menghasilkan teks lebih baik (kata=${rotEval.meaningfulWords}, domain=${rotEval.domainHits}, exp=${rotEval.hasExpiryCueWithDate}).`
            );
          }

          if (bestEval.isSufficient) {
            return bestText;
          }
        }
      }

      // 7. Tahap 4 (Crop Area Dokumen + Kontras Linear): Pangkas latar meja/taplak berpola saat tanggal jatuh tempo belum terbaca
      if (!bestEval.hasExpiryCueWithDate) {
        const rotatedBest =
          bestRotation === 0
            ? uprightBuffer
            : await sharp(uprightBuffer).rotate(bestRotation).toBuffer();
        const docBox = await detectForegroundDocumentBox(rotatedBest);
        if (docBox) {
          const croppedBuf = await sharp(rotatedBest).extract(docBox).toBuffer();
          const roiPath = makeTempPath(`deg${bestRotation}-roi`);
          await buildPreprocessedVariant(croppedBuf, roiPath, 0, "linear_clahe", meanLuma);
          await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
          const roiRes = await worker.recognize(roiPath);
          const roiText = roiRes.data.text.trim();
          const roiEval = scoreOcrTextAdequacy(roiText);
          if (isBetterOcrCandidate(roiEval, bestEval)) {
            bestText = roiText;
            bestEval = roiEval;
            console.log(
              `[OCR] Pemangkasan ROI dokumen (${bestRotation}°) meningkatkan skor ke ${roiEval.score} (exp=${roiEval.hasExpiryCueWithDate}).`
            );
          }
          if (bestEval.isSufficient) return bestText;
        }
      }

      // 8. Tahap 5 (Darurat Silau / Kartu Berpola Biru): Ekstraksi kanal merah + CLAHE
      if (!bestEval.isSufficient && bestEval.domainHits <= 1 && bestEval.meaningfulWords < 28) {
        const redPath = makeTempPath(`deg${bestRotation}-red`);
        await buildPreprocessedVariant(uprightBuffer, redPath, bestRotation, "red_clahe", meanLuma);
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
        const redRes = await worker.recognize(redPath);
        const redText = redRes.data.text.trim();
        const redEval = scoreOcrTextAdequacy(redText);
        if (
          isBetterOcrCandidate(redEval, bestEval) &&
          (redEval.hasExpiryCueWithDate || redEval.domainHits > bestEval.domainHits || redText.length >= bestText.length)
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

function isBetterOcrCandidate(
  candidate: TextAdequacyEvaluation,
  currentBest: TextAdequacyEvaluation
): boolean {
  if (
    candidate.hasExpiryCueWithDate &&
    !currentBest.hasExpiryCueWithDate &&
    candidate.domainHits >= 1
  ) {
    return true;
  }
  if (
    currentBest.hasExpiryCueWithDate &&
    !candidate.hasExpiryCueWithDate &&
    currentBest.domainHits >= 1
  ) {
    return false;
  }
  return candidate.score > currentBest.score;
}
