import {
  classifyDateRoles,
  DateRoleClassificationResult,
} from "./classification.service";

export type ExtractionMode = "HYBRID" | "BASELINE_NORM" | "BASELINE";

export interface SimExtractionResult {
  documentType: "SIM";
  extractionMode?: ExtractionMode;
  licenseClass: string | null;
  licenseNumber: string | null;
  fullName: string | null;
  placeOfBirth: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  occupation: string | null;
  expiryDate: string | null;
  dateRoleConfidence?: number | null;
  dateRoleDetails?: DateRoleClassificationResult;
  warnings: string[];
}

export interface StnkExtractionResult {
  documentType: "STNK";
  extractionMode?: ExtractionMode;
  plateNumber: string | null;
  ownerName: string | null;
  address: string | null;
  brandType: string | null;
  vehicleType: string | null;
  manufactureYear: string | null;
  cylinderCapacity: string | null;
  frameNumber: string | null;
  engineNumber: string | null;
  color: string | null;
  annualDueDate: string | null;
  expiryDate: string | null;
  dateRoleConfidence?: number | null;
  dateRoleDetails?: DateRoleClassificationResult;
  warnings: string[];
}

export interface PbbExtractionResult {
  documentType: "PBB";
  extractionMode?: ExtractionMode;
  nop: string | null;
  taxYear: string | null;
  taxpayerName: string | null;
  objectAddress: string | null;
  taxAmount: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  dateRoleConfidence?: number | null;
  dateRoleDetails?: DateRoleClassificationResult;
  warnings: string[];
}

export type DocumentExtractionResult =
  | SimExtractionResult
  | StnkExtractionResult
  | PbbExtractionResult;

// ==========================================
// ALGORITMA DUAL-METRIC LEVENSHTEIN & PARTIAL ALIGNMENT
// Sesuai Persamaan (2), (3), & (4) Bab II Proposal Revisi
// ==========================================

export const FUZZY_SIMILARITY_THRESHOLD = 0.75;

/**
 * Menghitung jarak edit minimum (insersi, delesi, substitusi) antara dua string
 * menggunakan pemrograman dinamis. Sesuai Persamaan (2) Bab II.
 */
export function levenshteinDistance(a: string, b: string): number {
  const s = a.toUpperCase().trim();
  const t = b.toUpperCase().trim();

  const m = s.length;
  const n = t.length;

  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
    }
  }

  return dp[m][n];
}

/**
 * Menghitung Similarity_global(a, b) = 1 - lev(a, b) / max(|a|, |b|).
 * Sesuai Persamaan (3) Bab II.
 */
export function calculateStringSimilarity(a: string, b: string): number {
  const s = a.toUpperCase().trim();
  const t = b.toUpperCase().trim();

  const maxLen = Math.max(s.length, t.length);
  if (maxLen === 0) return 1.0;

  const dist = levenshteinDistance(s, t);
  return Math.round((1 - dist / maxLen) * 1000) / 1000;
}

/**
 * Menghitung Normalized Partial Substring Alignment:
 * max_{s <= b, |s| = |a|} (1 - lev(a, s) / |a|) untuk |a| >= 4 dan |a| <= |b|.
 * Menangani ketidaklengkapan huruf pada label kunci hasil OCR sesuai Persamaan (4).
 */
export function calculatePartialSubstringSimilarity(a: string, b: string): number {
  const s = a.toUpperCase().trim();
  const t = b.toUpperCase().trim();

  if (s.length < 4 || s.length > t.length) return 0;

  const winLen = s.length;
  let best = 0;
  for (let i = 0; i <= t.length - winLen; i++) {
    const slice = t.slice(i, i + winLen);
    const dist = levenshteinDistance(s, slice);
    const sim = 1 - dist / winLen;
    if (sim > best) {
      best = sim;
    }
  }

  return Math.round(best * 1000) / 1000;
}

/**
 * Menghitung Similarity_dual(a, b) sesuai Persamaan (4) Bab II Proposal Revisi:
 * menggabungkan kemiripan utuh (global) dan pencocokan potongan berurutan (partial).
 */
export function calculateDualMetricSimilarity(a: string, b: string): number {
  const globalSim = calculateStringSimilarity(a, b);
  const partialSim = calculatePartialSubstringSimilarity(a, b);
  return Math.max(globalSim, partialSim);
}

function normalizeLabelForCompare(label: string): string {
  return label
    .toUpperCase()
    .replace(/[^A-Z0-9\s/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface FuzzyLabelMatch {
  line: string;
  index: number;
  valuePart: string;
  nextLine: string | null;
  matchedLabel: string;
  similarity: number;
}

/**
 * Mencari baris pada teks OCR yang memiliki label mirip dengan salah satu targetLabels
 * menggunakan Dual-Metric Similarity (ambang batas default tau_s = 0.75).
 * Mendukung konteks baris berikutnya (`nextLine`) apabila nilai berpindah baris.
 */
export function findLineByFuzzyLabel(
  lines: string[],
  targetLabels: string[],
  threshold: number = FUZZY_SIMILARITY_THRESHOLD
): FuzzyLabelMatch | null {
  let bestMatch: FuzzyLabelMatch | null = null;
  let bestRank = -1;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const nextLine = idx + 1 < lines.length ? lines[idx + 1] : null;
    let matchedColonOnLine = false;

    // 1. Prioritaskan baris dengan pemisah ':' atau ';' secara utuh
    const sepMatch = line.match(/^([^:：;]{2,44})[:：;]\s*(.*)$/);
    if (sepMatch) {
      const rawLeft = sepMatch[1].replace(/^\s*\d+\s*[.)]\s*/, "").trim();
      const rightVal = sepMatch[2].trim();
      const normLeft = normalizeLabelForCompare(rawLeft);

      for (const target of targetLabels) {
        const normTarget = normalizeLabelForCompare(target);
        const minLen =
          normTarget.length <= 4
            ? Math.min(3, normTarget.length)
            : Math.max(4, Math.ceil(normTarget.length * 0.55));
        if (normLeft.length < minLen) continue;

        const sim =
          normTarget.length <= 4
            ? calculateStringSimilarity(normLeft, normTarget)
            : calculateDualMetricSimilarity(normLeft, normTarget);
        const coverage = Math.min(1, normLeft.length / Math.max(1, normTarget.length));
        const rank = sim * 0.85 + coverage * 0.15;

        if (sim >= threshold && rank > bestRank) {
          bestRank = rank;
          matchedColonOnLine = true;
          bestMatch = {
            line,
            index: idx,
            valuePart: rightVal,
            nextLine,
            matchedLabel: target,
            similarity: sim,
          };
        }
      }
    }

    // Jika baris berpemisah titik dua sudah cocok penuh pada sisi label, jangan potong ulang label dengan token slicer
    if (matchedColonOnLine || sepMatch) {
      continue;
    }

    // 2. Pencocokan jendela token pada baris tanpa pemisah ':' (mis. spasi / pindah baris)
    //    Lewati baris bernomor data SIM ("1. NAMA", "2. TTL") agar isi data tidak dianggap label
    if (/^\s*\d+\s*[.)]\s*/.test(line)) {
      continue;
    }

    const tokens = line.trim().split(/\s+/);
    for (const target of targetLabels) {
      const normTarget = normalizeLabelForCompare(target);
      const targetTokenCount = normTarget.split(/\s+/).length;
      const minLen =
        normTarget.length <= 4
          ? Math.min(3, normTarget.length)
          : Math.max(4, Math.ceil(normTarget.length * 0.55));

      for (const winLen of [
        Math.max(1, targetTokenCount - 1),
        targetTokenCount,
        targetTokenCount + 1,
      ]) {
        if (winLen > tokens.length) continue;
        const candidateTokens = tokens.slice(0, winLen);
        const candidateStr = normalizeLabelForCompare(candidateTokens.join(" "));
        if (candidateStr.length < minLen) continue;

        const sim =
          normTarget.length <= 4
            ? calculateStringSimilarity(candidateStr, normTarget)
            : calculateDualMetricSimilarity(candidateStr, normTarget);
        const coverage = Math.min(1, candidateStr.length / Math.max(1, normTarget.length));
        const rank = sim * 0.85 + coverage * 0.15;

        if (sim >= threshold && rank > bestRank) {
          bestRank = rank;
          const remainderTokens = tokens.slice(winLen);
          const valuePart = remainderTokens
            .join(" ")
            .replace(/^[:：;.,\-]+\s*/, "")
            .trim();
          bestMatch = {
            line,
            index: idx,
            valuePart,
            nextLine,
            matchedLabel: target,
            similarity: sim,
          };
        }
      }
    }
  }

  return bestMatch;
}

// ==========================================
// PEMBERSIHAN & NORMALISASI DASAR
// ==========================================

function cleanLine(line: string): string {
  return line
    .replace(/[«»“”"]/g, "")
    .replace(/^[\s\-–—|:]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Mengoreksi substitusi karakter OCR yang sering tertukar pada sekuens angka:
 * O->0, I/l->1, Z->2, S->5, G->6, B->8.
 */
export function normalizeOcrDigits(input: string): string {
  return input
    .replace(/[Oo]/g, "0")
    .replace(/[Il|]/g, "1")
    .replace(/[Zz]/g, "2")
    .replace(/[Ss]/g, "5")
    .replace(/[Gg]/g, "6")
    .replace(/[Bb]/g, "8");
}

function usesDigitNormalization(mode: ExtractionMode): boolean {
  return mode === "HYBRID" || mode === "BASELINE_NORM";
}

/**
 * Menyamarkan informasi identitas sensitif (NIK 16 digit, Nomor SIM, NOP 18 digit, dan alamat)
 * pada raw_text sebelum disimpan ke database (PII Masking sesuai UU PDP No. 27 Tahun 2022).
 */
export function redactSensitiveRawText(rawText: string): string {
  return rawText
    .replace(/\b(\d{4})\d{8}(\d{4})\b/g, "$1********$2")
    .replace(/\b(\d{4})-(\d{4})-(\d{6})\b/g, "$1-****-****$3".slice(0, 16))
    .replace(
      /\b(\d{2}[.\s-]?\d{2})([.\s-]?\d{3}[.\s-]?\d{3}[.\s-]?\d{3}[-.\s]?\d{4})([.\s-]?\d)\b/g,
      "$1.***.***.***-****$3"
    )
    .replace(/\b(\d{4})\d{10}(\d{4})\b/g, "$1**********$2")
    .replace(
      /^(\s*(?:ALAMAT|ADDRESS|LETAK\s+OBJEK\s+PAJAK)\s*[:.]?\s*)(.+)$/gim,
      (_match, prefix: string, val: string) =>
        `${prefix}${val.slice(0, 5)}*** [REDACTED]`
    );
}

const MONTH_MAP: Record<string, number> = {
  JAN: 1, JANUARI: 1, JANUARY: 1,
  FEB: 2, FEBRUARI: 2, FEBRUARY: 2,
  MAR: 3, MARET: 3, MARCH: 3,
  APR: 4, APRIL: 4,
  MEI: 5, MAY: 5,
  JUN: 6, JUNI: 6, JUNE: 6,
  JUL: 7, JULI: 7, JULY: 7,
  AGU: 8, AGUS: 8, AGUSTUS: 8, AGS: 8, AUG: 8, AUGUST: 8,
  SEP: 9, SEPTEMBER: 9,
  OKT: 10, OKTOBER: 10, OCT: 10, OCTOBER: 10,
  NOV: 11, NOVEMBER: 11,
  DES: 12, DESEMBER: 12, DEC: 12, DECEMBER: 12,
};

function formatIsoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeDate(value: string): string | null {
  if (!value) return null;
  const trimmed = value.trim();

  const numMatch = trimmed.match(/^(\d{1,2})[ \t]*[./-][ \t]*(\d{1,2})[ \t]*[./-][ \t]*(\d{4})$/);
  if (numMatch) {
    return formatIsoDate(Number(numMatch[3]), Number(numMatch[2]), Number(numMatch[1]));
  }

  const isoMatch = trimmed.match(/^(\d{4})[ \t]*[./-][ \t]*(\d{1,2})[ \t]*[./-][ \t]*(\d{1,2})$/);
  if (isoMatch) {
    return formatIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  const textMonthMatch = trimmed.match(
    /^(\d{1,2})\s+([A-Za-z]{3,9})(?:\s*[\/&]\s*[A-Za-z]{3,9})?\s+(\d{4})$/
  );
  if (textMonthMatch) {
    const day = Number(textMonthMatch[1]);
    const monthKey = textMonthMatch[2].toUpperCase();
    const month = MONTH_MAP[monthKey];
    const year = Number(textMonthMatch[3]);
    if (month) {
      return formatIsoDate(year, month, day);
    }
  }

  return null;
}

export function findDate(
  value: string,
  mode: ExtractionMode = "HYBRID"
): string | null {
  const textMonthMatch = value.match(
    /\b(\d{1,2})\s+([A-Za-z]{3,9}(?:\s*[\/&]\s*[A-Za-z]{3,9})?)\s+(\d{4})\b/
  );
  if (textMonthMatch) {
    const normalized = normalizeDate(textMonthMatch[0]);
    if (normalized) return normalized;
  }

  const numMatch = value.match(/\b\d{1,2}[ \t]*[./-][ \t]*\d{1,2}[ \t]*[./-][ \t]*\d{4}\b/);
  if (numMatch) {
    const normalized = normalizeDate(numMatch[0]);
    if (normalized) return normalized;
  }

  const isoMatch = value.match(/\b\d{4}[ \t]*[./-][ \t]*\d{1,2}[ \t]*[./-][ \t]*\d{1,2}\b/);
  if (isoMatch) {
    const normalized = normalizeDate(isoMatch[0]);
    if (normalized) return normalized;
  }

  if (usesDigitNormalization(mode)) {
    const noisyTextMonth = value.match(
      /\b([0-9OIlSBG]{1,2})\s+([A-Za-z]{3,9}(?:\s*[\/&]\s*[A-Za-z]{3,9})?)\s+([0-9OIlSBG]{4})\b/i
    );
    if (noisyTextMonth) {
      const cleaned = `${normalizeOcrDigits(noisyTextMonth[1])} ${noisyTextMonth[2]} ${normalizeOcrDigits(noisyTextMonth[3])}`;
      const normalized = normalizeDate(cleaned);
      if (normalized) return normalized;
    }

    const noisyDateToken = value.match(
      /\b[0-9OIlSBG]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBG]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBG]{4}\b/i
    );
    if (noisyDateToken) {
      const cleanedToken = normalizeOcrDigits(noisyDateToken[0]);
      const normalized = normalizeDate(cleanedToken);
      if (normalized) return normalized;
    }
  }

  return null;
}

function extractFieldLine(lines: string[], pattern: RegExp): string | null {
  const line = lines.find((item) => pattern.test(item));
  if (!line) return null;

  const separatorIndex = line.search(/[:：]/);
  if (separatorIndex >= 0) {
    return line.slice(separatorIndex + 1).trim() || null;
  }
  return null;
}

function cleanAddress(value: string): string {
  return value
    .replace(/^[\s\-–—,.:;]+/, "")
    .replace(/[\s,]+/g, " ")
    .replace(/\s*,\s*/g, ", ")
    .replace(/(?:,\s*){2,}/g, ", ")
    .trim()
    .replace(/[,;.\s]+$/, "");
}

function cleanOccupation(value: string): string {
  return value
    .replace(/^\s*\d+\s*[.)]\s*/, "")
    .replace(/^[\s\-–—,.:;_]+/, "")
    .replace(/^[A-Z]\s*[,.:;]+\s*/i, "")
    .replace(/^[\s.,:;_-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractWithCrossLineFallback(
  fuzzy: FuzzyLabelMatch | null
): string | null {
  if (!fuzzy) return null;
  if (fuzzy.valuePart && fuzzy.valuePart.trim()) return fuzzy.valuePart.trim();
  if (fuzzy.nextLine && fuzzy.nextLine.trim()) return fuzzy.nextLine.trim();
  return null;
}

// ==========================================
// 1. EKSTRAKSI SURAT IZIN MENGEMUDI (SIM)
// ==========================================

function extractSimNumber(
  text: string,
  mode: ExtractionMode = "HYBRID"
): string | null {
  const match = text.match(/\b\d{4}-\d{4}-\d{6}\b/);
  if (match) return match[0];

  const fallback14 = text.match(/\b\d{14}\b/);
  if (fallback14) {
    const num = fallback14[0];
    return `${num.slice(0, 4)}-${num.slice(4, 8)}-${num.slice(8)}`;
  }

  const fallback12to16 = text.match(/\b\d{12,16}\b/);
  if (fallback12to16) {
    return fallback12to16[0];
  }

  if (usesDigitNormalization(mode)) {
    const noisyMatch = text.match(
      /\b[0-9OIlSBGZ]{4}-[0-9OIlSBGZ]{4}-[0-9OIlSBGZ]{6}\b/i
    );
    if (noisyMatch) {
      const cleaned = normalizeOcrDigits(noisyMatch[0]);
      if (/^\d{4}-\d{4}-\d{6}$/.test(cleaned)) {
        return cleaned;
      }
    }

    const noisyDigits = text.match(/\b[0-9OIlSBGZ]{12,16}\b/i);
    if (noisyDigits) {
      const cleaned = normalizeOcrDigits(noisyDigits[0]);
      if (/^\d{14}$/.test(cleaned)) {
        return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 8)}-${cleaned.slice(8)}`;
      }
      if (/^\d{12,16}$/.test(cleaned)) {
        return cleaned;
      }
    }
  }

  return null;
}

function normalizeSimClassToken(rawClass: string): string {
  return rawClass
    .toUpperCase()
    .replace(/\s+/g, " ")
    .replace(/^([BCD])\s+(I{1,2})\b/, "$1 $2")
    .trim();
}

function extractLicenseClass(
  text: string,
  mode: ExtractionMode = "HYBRID"
): string | null {
  const match = text.match(
    /(?:SURAT[ \t]+IZIN[ \t]+MENGEMUDI|DRIVING[ \t]+LICEN[CS]E)[ \t]+([A-D](?:[ \t]*I{1,2})?(?:[ \t]+UMUM)?)\b/i
  );
  if (match) {
    return normalizeSimClassToken(match[1]);
  }

  const fallback = text.match(
    /\bSIM[ \t]*([A-D](?:[ \t]*I{1,2})?(?:[ \t]+UMUM)?)\b/i
  );
  if (fallback) {
    return normalizeSimClassToken(fallback[1]);
  }

  if (mode === "HYBRID") {
    const lines = text.split("\n");
    for (let i = 0; i < lines.length - 1; i++) {
      if (/(?:DRIVING\s+LICEN[CS]E|SURAT\s+IZIN\s+MENGEMUDI)/i.test(lines[i])) {
        const nextSingle = lines[i + 1].trim().match(/^([A-D](?:\s*I{1,2})?(?:\s+UMUM)?)$/i);
        if (nextSingle) {
          return normalizeSimClassToken(nextSingle[1]);
        }
      }
    }

    const fuzzyHeader = findLineByFuzzyLabel(lines, [
      "SURAT IZIN MENGEMUDI",
      "DRIVING LICENSE",
    ]);
    if (fuzzyHeader?.valuePart) {
      const classMatch = fuzzyHeader.valuePart.match(
        /^([A-D](?:\s*I{1,2})?(?:\s+UMUM)?)\b/i
      );
      if (classMatch) {
        return normalizeSimClassToken(classMatch[1]);
      }
    }
  }

  return null;
}

export function extractSimInformation(
  rawText: string,
  mode: ExtractionMode = "HYBRID"
): SimExtractionResult {
  const warnings: string[] = [];

  const normalizedText = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean)
    .join("\n");

  const lines = normalizedText.split("\n");
  const dateRoles = classifyDateRoles(normalizedText, "SIM");

  // Fokuskan pencarian field bernomor (1..6) setelah header/nomor SIM agar noise latar belakang (mis. keyboard) tidak ikut tertangkap
  const simAnchorIdx = lines.findIndex((line) =>
    /(?:SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICEN[CS]E|\b\d{4}-\d{4}-\d{6}\b)/i.test(
      line
    )
  );
  const simLines = simAnchorIdx >= 0 ? lines.slice(simAnchorIdx) : lines;

  // 1. Nama pemilik
  let fullName: string | null = null;
  const nameLine = simLines.find((line) => /^\s*1\s*[.)]\s*[A-Za-z]{2,}/.test(line)) ?? simLines.find((line) => /^\s*1\s*[.)]\s*/.test(line));
  if (nameLine) {
    fullName = nameLine.replace(/^\s*1\s*[.)]\s*/, "").trim() || null;
  } else if (mode === "HYBRID") {
    const fuzzyName = findLineByFuzzyLabel(lines, ["NAMA", "NAMA LENGKAP"]);
    fullName = extractWithCrossLineFallback(fuzzyName);
  }

  // 2. Tempat dan tanggal lahir
  let birthLine =
    simLines.find((line) => /^\s*2\s*[.)]\s*/.test(line) && Boolean(findDate(line, mode))) ??
    simLines.find((line) => /^\s*2\s*[.)]\s*/.test(line)) ??
    null;
  let birthValue = birthLine ? birthLine.replace(/^\s*2\s*[.)]\s*/, "") : null;

  if (!birthValue && mode === "HYBRID") {
    const fuzzyBirth = findLineByFuzzyLabel(lines, [
      "TEMPAT TGL LAHIR",
      "TEMPAT/TGL LAHIR",
      "TTL",
    ]);
    birthValue = extractWithCrossLineFallback(fuzzyBirth);
  }

  let placeOfBirth: string | null = null;
  let dateOfBirth: string | null = null;

  if (birthValue) {
    dateOfBirth = findDate(birthValue, mode);

    const dateMatch = birthValue.match(
      /\b[0-9OIlSBGZ]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBGZ]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBGZ]{4}\b/i
    );
    if (dateMatch && dateMatch.index !== undefined) {
      placeOfBirth =
        birthValue.slice(0, dateMatch.index).replace(/[,;\s]+$/, "").trim() || null;
    }
  }

  // 3. Masa berlaku SIM 5 tahunan
  let expiryDate: string | null = null;
  const expiryLineIndex = lines.findIndex((line) =>
    /berlaku|hingga|expiry|expiration|valid\s*(?:until|through)|s\/d/i.test(line)
  );

  if (expiryLineIndex !== -1) {
    expiryDate = findDate(lines[expiryLineIndex], mode);
    if (!expiryDate && mode === "HYBRID" && expiryLineIndex + 1 < lines.length) {
      expiryDate = findDate(lines[expiryLineIndex + 1], mode);
    }
  }

  if (!expiryDate && mode === "HYBRID") {
    const fuzzyExpiry = findLineByFuzzyLabel(lines, [
      "BERLAKU HINGGA",
      "BERLAKU S/D",
      "MASA BERLAKU",
      "BERLAKU SAMPAI",
    ]);
    if (fuzzyExpiry) {
      const candidateExp =
        findDate(fuzzyExpiry.valuePart, mode) ??
        findDate(fuzzyExpiry.line, mode) ??
        (fuzzyExpiry.nextLine ? findDate(fuzzyExpiry.nextLine, mode) : null);
      if (candidateExp && candidateExp !== dateOfBirth) {
        expiryDate = candidateExp;
      }
    }
  }

  if (!expiryDate && mode === "HYBRID") {
    if (dateRoles.best_by_role.FIVE_YEAR_EXPIRY) {
      expiryDate = dateRoles.best_by_role.FIVE_YEAR_EXPIRY.iso_date;
    }
  }

  if (!expiryDate && mode === "HYBRID") {
    for (let i = simLines.length - 1; i >= 0; i--) {
      if (/^\s*2\s*[.)]|\bLAHIR\b/i.test(simLines[i])) continue;
      const candidateDate = findDate(simLines[i], mode);
      if (candidateDate && candidateDate !== dateOfBirth && candidateDate >= "2020-01-01") {
        expiryDate = candidateDate;
        warnings.push(
          "Tanggal masa berlaku dideteksi tanpa label eksplisit. Harap pastikan kembali kebenaran tanggal."
        );
        break;
      }
    }
  }

  if (!expiryDate) {
    warnings.push(
      "Tanggal masa berlaku belum dapat dipastikan. Periksa gambar asli atau masukkan tanggal secara manual."
    );
  }

  const genderLine =
    lines.find((line) => /\b(pria|laki-laki|wanita|perempuan)\b/i.test(line)) ?? "";
  let gender: string | null = null;
  if (/\b(pria|laki-laki)\b/i.test(genderLine)) {
    gender = "Laki-laki";
  } else if (/\b(wanita|perempuan)\b/i.test(genderLine)) {
    gender = "Perempuan";
  }

  let occupation: string | null = null;
  const occupationLine = lines.find((line) =>
    /pegawai|swasta|pelajar|mahasiswa|wiraswasta|pensiunan|pekerjaan/i.test(line)
  );
  if (occupationLine) {
    occupation = cleanOccupation(occupationLine) || null;
  } else if (mode === "HYBRID") {
    const fuzzyOcc = findLineByFuzzyLabel(lines, ["PEKERJAAN"]);
    if (fuzzyOcc?.valuePart) {
      occupation = cleanOccupation(fuzzyOcc.valuePart) || null;
    }
  }

  let address = extractFieldLine(lines, /^\s*(?:alamat|address)\s*[:：]/i);
  if (!address && mode === "HYBRID") {
    const fuzzyAddr = findLineByFuzzyLabel(lines, ["ALAMAT", "ADDRESS"]);
    const rawAddr = extractWithCrossLineFallback(fuzzyAddr);
    if (rawAddr) address = cleanAddress(rawAddr);
  }

  if (!address) {
    const addressLineIndex = lines.findIndex(
      (line) =>
        /^\s*(?:pt\s*)?4\s*[.)]?\s*/i.test(line) || /\b(?:jl|jalan)\b/i.test(line)
    );
    if (addressLineIndex !== -1) {
      const addressParts: string[] = [];
      for (let i = addressLineIndex; i < lines.length; i++) {
        const line = lines[i];
        if (
          i > addressLineIndex &&
          (/^\s*\d+\s*[.)]/.test(line) ||
            /pegawai|swasta|pelajar|mahasiswa|wiraswasta|pensiunan|pekerjaan|berlaku|hingga/i.test(
              line
            ) ||
            findDate(line, mode))
        ) {
          break;
        }
        const cleaned = line.replace(/^\s*(?:pt\s*)?4\s*[.)]?\s*/i, "");
        if (cleaned) addressParts.push(cleaned);
      }
      address = addressParts.length ? cleanAddress(addressParts.join(", ")) : null;
    }
  } else {
    address = cleanAddress(address);
  }

  const result: SimExtractionResult = {
    documentType: "SIM",
    extractionMode: mode,
    licenseClass: extractLicenseClass(normalizedText, mode),
    licenseNumber: extractSimNumber(normalizedText, mode),
    fullName,
    placeOfBirth,
    dateOfBirth,
    gender,
    address,
    occupation,
    expiryDate,
    dateRoleConfidence: dateRoles.overall_confidence || null,
    dateRoleDetails: dateRoles,
    warnings,
  };

  if (!result.licenseNumber) {
    warnings.push("Nomor SIM belum berhasil dikenali.");
  }
  if (!result.fullName) {
    warnings.push("Nama pemilik belum berhasil dikenali.");
  }
  if (!result.dateOfBirth) {
    warnings.push("Tanggal lahir belum berhasil dikenali.");
  }

  return result;
}

// ==========================================
// 2. EKSTRAKSI SURAT TANDA NOMOR KENDARAAN (STNK)
// ==========================================

export function extractStnkInformation(
  rawText: string,
  mode: ExtractionMode = "HYBRID"
): StnkExtractionResult {
  const warnings: string[] = [];

  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const text = lines.join("\n");
  const dateRoles = classifyDateRoles(text, "STNK");

  // 1. Nomor Registrasi / Plat Polisi
  let plateNumber: string | null = null;
  const plateIdx = lines.findIndex((l) =>
    /NOMOR\s+REGISTRASI|NO\.?\s*POLISI|NO\.?\s*REGISTRASI|\bNRKB\b/i.test(l)
  );

  if (plateIdx !== -1) {
    const m = lines[plateIdx].match(
      /(?:NOMOR\s+REGISTRASI|NO\.?\s*POLISI|NO\.?\s*REGISTRASI|\bNRKB\b)\s*[:.]?\s*([A-Z]{1,2}\s*[0-9OIlSBGZ]{1,4}\s*[A-Z]{1,3})/i
    );
    if (m) {
      const rawNumPart = m[1];
      const parts = rawNumPart.match(/^([A-Z]{1,2})\s*([0-9OIlSBGZ]{1,4})\s*([A-Z]{1,3})$/i);
      if (parts) {
        const digits = usesDigitNormalization(mode)
          ? normalizeOcrDigits(parts[2])
          : parts[2];
        if (/^\d{1,4}$/.test(digits)) {
          plateNumber = `${parts[1].toUpperCase()} ${digits} ${parts[3].toUpperCase()}`;
        }
      }
    }
    if (!plateNumber && mode === "HYBRID" && plateIdx + 1 < lines.length) {
      const nextM = lines[plateIdx + 1].match(
        /\b([A-Z]{1,2})\s*(\d{1,4})\s*([A-Z]{1,3})\b/i
      );
      if (nextM) {
        plateNumber = `${nextM[1].toUpperCase()} ${nextM[2]} ${nextM[3].toUpperCase()}`;
      }
    }
  }

  if (!plateNumber && mode === "HYBRID") {
    const fuzzyPlate = findLineByFuzzyLabel(lines, [
      "NOMOR REGISTRASI",
      "NOMOR POLISI",
      "R POLISI",
      "NO REGISTRASI",
      "NO POLISI",
    ]);
    const plateSrc = extractWithCrossLineFallback(fuzzyPlate);
    if (plateSrc) {
      const m = plateSrc.match(
        /\b([A-Z]{1,2})\s*([0-9OIlSBGZ]{1,4})\s*([A-Z]{1,3})\b/i
      );
      if (m) {
        const d = normalizeOcrDigits(m[2]);
        if (/^\d{1,4}$/.test(d)) {
          plateNumber = `${m[1].toUpperCase()} ${d} ${m[3].toUpperCase()}`;
        }
      }
    }

    if (!plateNumber) {
      const standalonePlate =
        text.match(/\b([A-Z]{1,2})\s+(\d{3,4})\s+([A-Z]{1,3})\b/) ??
        text.match(/\b([A-Z]{1,2})\s+(\d{1,4})\s+([A-Z]{2,3})\b/);
      if (standalonePlate) {
        plateNumber = `${standalonePlate[1]} ${standalonePlate[2]} ${standalonePlate[3]}`;
      }
    }
  }

  // 2. Nama Pemilik
  let ownerName: string | null = null;
  const nameIdx = lines.findIndex((l) => /NAMA\s+PEMILIK\b/i.test(l));
  if (nameIdx !== -1) {
    const m = lines[nameIdx].match(/NAMA\s+PEMILIK(?:\s*[:：.;]+|\s+)(.*)$/i);
    const candidate = m?.[1]?.replace(/^[:：.;\s]+/, "").trim() || "";
    if (
      candidate &&
      /[A-Za-z0-9]/.test(candidate) &&
      !/^NAME\s+OF\s+OWNER\b/i.test(candidate)
    ) {
      ownerName = candidate;
    } else if (mode === "HYBRID" && nameIdx + 1 < lines.length) {
      const nextCand = lines[nameIdx + 1].replace(/^[:：.;\s]+/, "").trim();
      if (nextCand && /[A-Za-z0-9]/.test(nextCand)) {
        ownerName = nextCand;
      }
    }
  } else if (mode === "HYBRID") {
    const fuzzyOwner = findLineByFuzzyLabel(lines, ["NAMA PEMILIK"]);
    ownerName = extractWithCrossLineFallback(fuzzyOwner);
  }

  // 3. Alamat Pemilik
  let address: string | null = null;
  const addrIdx = lines.findIndex((l) => /^ALAMAT\s*[:.]/i.test(l));
  if (addrIdx !== -1) {
    const m = lines[addrIdx].match(/^ALAMAT\s*[:.]\s*(.+)$/i);
    if (m?.[1]?.trim()) {
      address = cleanAddress(m[1]);
    } else if (mode === "HYBRID" && addrIdx + 1 < lines.length) {
      address = cleanAddress(lines[addrIdx + 1]) || null;
    }
  } else if (mode === "HYBRID") {
    const fuzzyAddr = findLineByFuzzyLabel(lines, ["ALAMAT"]);
    const rawAddr = extractWithCrossLineFallback(fuzzyAddr);
    if (rawAddr) address = cleanAddress(rawAddr);
  }

  // 4. Merk / Tipe Kendaraan
  let brandType: string | null = null;
  const brandLine = lines.find((l) => /MERK\s*[\/&]\s*T(?:IPE|YPE)\s*[:.]/i.test(l));
  if (brandLine) {
    const m = brandLine.match(/MERK\s*[\/&]\s*T(?:IPE|YPE)\s*[:.]\s*(.+)$/i);
    if (m?.[1]?.trim()) brandType = m[1].trim();
  } else {
    const merkOnly = lines.find((l) => /^MERK\s*[:.]/i.test(l));
    const tipeOnly = lines.find((l) => /^T(?:IPE|YPE)\s*[:.]/i.test(l));
    const mVal = merkOnly?.match(/^MERK\s*[:.]\s*(.+)$/i)?.[1]?.trim();
    const tVal = tipeOnly?.match(/^T(?:IPE|YPE)\s*[:.]\s*(.+)$/i)?.[1]?.trim();
    if (mVal || tVal) {
      brandType = [mVal, tVal].filter(Boolean).join(" / ");
    } else if (mode === "HYBRID") {
      const fuzzyBrand = findLineByFuzzyLabel(lines, ["MERK / TYPE", "MERK / TIPE", "MERK TYPE"]);
      brandType = extractWithCrossLineFallback(fuzzyBrand);
    }
  }

  // 5. Jenis / Model Kendaraan
  let vehicleType: string | null = null;
  const modelLine = lines.find((l) => /JENIS\s*[\/&]\s*MODEL\s*[:.]/i.test(l));
  if (modelLine) {
    const m = modelLine.match(/JENIS\s*[\/&]\s*MODEL\s*[:.]\s*(.+)$/i);
    if (m?.[1]?.trim()) vehicleType = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyModel = findLineByFuzzyLabel(lines, ["JENIS / MODEL", "JENIS MODEL"]);
    vehicleType = extractWithCrossLineFallback(fuzzyModel);
  }

  // 6. Tahun Pembuatan
  let manufactureYear: string | null = null;
  const yearLine = lines.find((l) => /TAHUN\s+PEMBUATAN\s*[:.]/i.test(l));
  if (yearLine) {
    const m = yearLine.match(/TAHUN\s+PEMBUATAN\s*[:.]?\s*(\d{4})/i);
    if (m?.[1]) manufactureYear = m[1];
  } else if (mode === "HYBRID") {
    const fuzzyYear = findLineByFuzzyLabel(lines, ["TAHUN PEMBUATAN"]);
    const rawYear = extractWithCrossLineFallback(fuzzyYear);
    if (rawYear) {
      const m = normalizeOcrDigits(rawYear).match(/\b(\d{4})\b/);
      if (m?.[1]) manufactureYear = m[1];
    }
  }

  // 7. Isi Silinder
  let cylinderCapacity: string | null = null;
  const silinderLine = lines.find((l) => /ISI\s+SILINDER\s*[:.]/i.test(l));
  if (silinderLine) {
    const m = silinderLine.match(/ISI\s+SILINDER\s*[:.]?\s*(\d+\s*(?:CC)?)/i);
    if (m?.[1]) cylinderCapacity = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyCyl = findLineByFuzzyLabel(lines, ["ISI SILINDER"]);
    cylinderCapacity = extractWithCrossLineFallback(fuzzyCyl);
  }

  // 8. Nomor Rangka / VIN
  let frameNumber: string | null = null;
  const frameLine = lines.find((l) =>
    /(?:NOMOR\s+RANGKA|NO\.?\s*RANGKA|\bVIN\b)\s*[:.]/i.test(l)
  );
  if (frameLine) {
    const m = frameLine.match(
      /(?:NOMOR\s+RANGKA|NO\.?\s*RANGKA|\bVIN\b)\s*[:.]?\s*([A-Z0-9\-]+)/i
    );
    if (m?.[1]) frameNumber = m[1].trim().toUpperCase();
  } else if (mode === "HYBRID") {
    const fuzzyFrame = findLineByFuzzyLabel(lines, ["NOMOR RANGKA", "NO RANGKA"]);
    const rawFrame = extractWithCrossLineFallback(fuzzyFrame);
    if (rawFrame) frameNumber = rawFrame.split(/\s+/)[0].toUpperCase();
  }

  // 9. Nomor Mesin
  let engineNumber: string | null = null;
  const engineLine = lines.find((l) => /(?:NOMOR\s+MESIN|NO\.?\s*MESIN)\s*[:.]/i.test(l));
  if (engineLine) {
    const m = engineLine.match(/(?:NOMOR\s+MESIN|NO\.?\s*MESIN)\s*[:.]?\s*([A-Z0-9\-]+)/i);
    if (m?.[1]) engineNumber = m[1].trim().toUpperCase();
  } else if (mode === "HYBRID") {
    const fuzzyEngine = findLineByFuzzyLabel(lines, ["NOMOR MESIN", "NO MESIN"]);
    const rawEng = extractWithCrossLineFallback(fuzzyEngine);
    if (rawEng) engineNumber = rawEng.split(/\s+/)[0].toUpperCase();
  }

  // 10. Warna Kendaraan
  let color: string | null = null;
  const colorLine = lines.find((l) => /^WARNA\s*[:.]/i.test(l));
  if (colorLine) {
    const m = colorLine.match(/^WARNA\s*[:.]?\s*([A-Z\s]+)$/i);
    if (m?.[1]) color = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyColor = findLineByFuzzyLabel(lines, ["WARNA"]);
    color = extractWithCrossLineFallback(fuzzyColor);
  }

  // 11. Tanggal Pajak Tahunan (PKB / Jatuh Tempo Pajak)
  const isSkpdSheet =
    /KETETAPAN\s+PAJAK\s+DAERAH|SWDKLLJ|NO\.?\s*SKUM|KOHIR|PKB\s+TERAKHIR|PEMBAHARUAN\s+STNK/i.test(
      text
    ) &&
    !/SURAT\s+TANDA\s+NOMOR\s+KENDARAAN|VEHICLE\s+REGISTRATION\s+CERTIFICATE|DATE\s+OF\s+EXPIRE/i.test(
      text
    );

  let annualDueDate: string | null = null;
  const pkbIdx = lines.findIndex(
    (l) =>
      !/(?:PKB\s+TERAKHIR|DITETAPKAN)/i.test(l) &&
      /(?:TANGGAL\s*PEMBAYARAN|JATUH\s*TEMPO|MASA\s*PAJAK|PKB|TETAPAN)\s*[:.]/i.test(l)
  );
  if (pkbIdx !== -1) {
    annualDueDate = findDate(lines[pkbIdx], mode);
    if (!annualDueDate && mode === "HYBRID" && pkbIdx + 1 < lines.length) {
      annualDueDate = findDate(lines[pkbIdx + 1], mode);
    }
  } else if (isSkpdSheet) {
    const skpdDueIdx = lines.findIndex((l) => /BERLAKU\s*SAMPAI/i.test(l));
    if (skpdDueIdx !== -1) {
      annualDueDate =
        findDate(lines[skpdDueIdx], mode) ??
        (mode === "HYBRID" && skpdDueIdx + 1 < lines.length
          ? findDate(lines[skpdDueIdx + 1], mode)
          : null);
    }
  } else if (mode === "HYBRID") {
    const fuzzyPkb = findLineByFuzzyLabel(lines, [
      "JATUH TEMPO PAJAK",
      "JATUH TEMPO PKB",
      "MASA PAJAK PKB",
      "TANGGAL PEMBAYARAN",
      "MASA BERLAKU PKB",
      "PKB BERLAKU S/D",
    ]);
    if (
      fuzzyPkb &&
      !/PKB\s+TERAKHIR|DITETAPKAN/i.test(fuzzyPkb.line) &&
      !(
        /BERLAKU\s*(?:SAMPAI|S\/D|HINGGA)|MASA\s*BERLAKU\s*STNK/i.test(fuzzyPkb.line) &&
        !/PKB|PAJAK|SKPD/i.test(fuzzyPkb.line)
      )
    ) {
      annualDueDate =
        findDate(fuzzyPkb.valuePart, mode) ??
        findDate(fuzzyPkb.line, mode) ??
        (fuzzyPkb.nextLine ? findDate(fuzzyPkb.nextLine, mode) : null);
    }
  }

  // 12. Tanggal Berlaku STNK 5 Tahun (Berlaku Sampai)
  let expiryDate: string | null = null;
  if (!isSkpdSheet) {
    const expiryIdx = lines.findIndex((l) =>
      /(?:BERLAKU\s*SAMPAI(?:\s*\/\s*DATE\s+OF\s+EXPIRE?)?|MASA\s*BERLAKU\s*STNK|DATE\s+OF\s+EXPIRE?)\s*[:.]?/i.test(
        l
      )
    );
    if (expiryIdx !== -1) {
      expiryDate = findDate(lines[expiryIdx], mode);
      if (!expiryDate && mode === "HYBRID" && expiryIdx + 1 < lines.length) {
        expiryDate = findDate(lines[expiryIdx + 1], mode);
      }
      if (
        !expiryDate &&
        mode === "HYBRID" &&
        expiryIdx + 2 < lines.length &&
        !/PKB\s+TERAKHIR|DITETAPKAN|PETUGAS/i.test(lines[expiryIdx + 2])
      ) {
        expiryDate = findDate(lines[expiryIdx + 2], mode);
      }
    } else if (mode === "HYBRID") {
      const fuzzyExp = findLineByFuzzyLabel(lines, [
        "BERLAKU SAMPAI",
        "BERLAKU SAMPAI / DATE OF EXPIRE",
        "MASA BERLAKU STNK",
        "BERLAKU S/D",
      ]);
      if (fuzzyExp && !/PKB\s+TERAKHIR|DITETAPKAN/i.test(fuzzyExp.line)) {
        expiryDate =
          findDate(fuzzyExp.valuePart, mode) ??
          findDate(fuzzyExp.line, mode) ??
          (fuzzyExp.nextLine ? findDate(fuzzyExp.nextLine, mode) : null);
      }
    }
  }

  // Heuristik klasifikasi peran tanggal + penurunan otomatis jadwal PKB tahunan STNK
  if (mode === "HYBRID") {
    if (!annualDueDate && dateRoles.best_by_role.STNK_PKB_ANNUAL) {
      annualDueDate = dateRoles.best_by_role.STNK_PKB_ANNUAL.iso_date;
    }
    if (!expiryDate && !isSkpdSheet && dateRoles.best_by_role.FIVE_YEAR_EXPIRY) {
      expiryDate = dateRoles.best_by_role.FIVE_YEAR_EXPIRY.iso_date;
    }

    if (!annualDueDate || (!expiryDate && !isSkpdSheet)) {
      const maxReasonableYear = new Date().getUTCFullYear() + 8;
      const datesFound: string[] = [];
      for (let li = 0; li < lines.length; li++) {
        const line = lines[li];
        const prev = li > 0 ? lines[li - 1] : "";
        if (
          /PKB\s+TERAKHIR|DITETAPKAN|PETUGAS\s+PENETAPAN|KOREKTOR/i.test(line) ||
          /DITETAPKAN\s+TANGGAL|PETUGAS\s+PENETAPAN|KOREKTOR/i.test(prev)
        ) {
          continue;
        }
        const d = findDate(line, mode);
        if (
          d &&
          Number(d.slice(0, 4)) <= maxReasonableYear &&
          !datesFound.includes(d) &&
          dateRoles.candidates.find((c) => c.iso_date === d)?.predicted_role !==
            "NON_EXPIRY_DATE"
        ) {
          datesFound.push(d);
        }
      }

      if (datesFound.length >= 2) {
        datesFound.sort();
        if (!annualDueDate) {
          annualDueDate = isSkpdSheet ? datesFound[datesFound.length - 1] : datesFound[0];
        }
        if (!expiryDate && !isSkpdSheet) expiryDate = datesFound[datesFound.length - 1];
      } else if (datesFound.length === 1) {
        if (isSkpdSheet && !annualDueDate) {
          annualDueDate = datesFound[0];
        } else if (!expiryDate && !isSkpdSheet) {
          expiryDate = datesFound[0];
        }
      }
    }

    if (isSkpdSheet) {
      const maxReasonableYear = new Date().getUTCFullYear() + 8;
      const skpdCandidates = lines
        .filter((line, idx) => {
          const prev = idx > 0 ? lines[idx - 1] : "";
          return (
            !/PKB\s+TERAKHIR|DITETAPKAN|PETUGAS\s+PENETAPAN|KOREKTOR/i.test(line) &&
            !/DITETAPKAN\s+TANGGAL|PETUGAS\s+PENETAPAN|KOREKTOR/i.test(prev)
          );
        })
        .map((line) => findDate(line, mode))
        .filter((d): d is string => Boolean(d))
        .filter((d) => Number(d.slice(0, 4)) <= maxReasonableYear)
        .filter(
          (d) =>
            dateRoles.candidates.find((c) => c.iso_date === d)?.predicted_role !==
            "NON_EXPIRY_DATE"
        );
      if (skpdCandidates.length > 0) {
        skpdCandidates.sort();
        const latestSkpdDue = skpdCandidates[skpdCandidates.length - 1];
        if (!annualDueDate || latestSkpdDue > annualDueDate) {
          annualDueDate = latestSkpdDue;
        }
      }
    }

    // Cegah tanggal tunggal 5-tahunan terbaca ganda sebagai PKB tahunan bila tidak ada kandidat SKPD
    if (
      annualDueDate &&
      expiryDate &&
      annualDueDate === expiryDate &&
      dateRoles.candidates.length === 1 &&
      dateRoles.best_by_role.FIVE_YEAR_EXPIRY &&
      !dateRoles.best_by_role.STNK_PKB_ANNUAL
    ) {
      annualDueDate = null;
    }

    // Penurunan otomatis jatuh tempo PKB tahunan dari tanggal-bulan masa berlaku 5 tahunan STNK
    if (expiryDate && !annualDueDate) {
      const [, monthStr, dayStr] = expiryDate.split("-");
      const expYear = Number(expiryDate.slice(0, 4));
      const now = new Date();
      const currentYear = now.getUTCFullYear();
      let targetYear = Math.min(currentYear, expYear);
      const candidateThisYear = formatIsoDate(
        targetYear,
        Number(monthStr),
        Number(dayStr)
      );
      if (candidateThisYear) {
        const todayIso = now.toISOString().slice(0, 10);
        if (candidateThisYear < todayIso && targetYear + 1 <= expYear) {
          targetYear += 1;
        }
        annualDueDate =
          formatIsoDate(targetYear, Number(monthStr), Number(dayStr)) ??
          candidateThisYear;
      }
    }
  }

  if (!plateNumber) {
    warnings.push("Nomor Plat / Registrasi STNK belum berhasil dikenali.");
  }
  if (!isSkpdSheet && !expiryDate) {
    warnings.push("Masa berlaku STNK 5 tahun belum berhasil dikenali.");
  } else if (isSkpdSheet && !annualDueDate) {
    warnings.push("Tanggal jatuh tempo PKB tahunan pada SKPD belum berhasil dikenali.");
  }

  return {
    documentType: "STNK",
    extractionMode: mode,
    plateNumber,
    ownerName,
    address,
    brandType,
    vehicleType,
    manufactureYear,
    cylinderCapacity,
    frameNumber,
    engineNumber,
    color,
    annualDueDate,
    expiryDate,
    dateRoleConfidence: dateRoles.overall_confidence || null,
    dateRoleDetails: dateRoles,
    warnings,
  };
}

// ==========================================
// 3. EKSTRAKSI SURAT PEMBERITAHUAN PAJAK TERHUTANG (SPPT PBB-P2)
// ==========================================

function formatNop18Digits(rawDigits: string): string | null {
  const digits = rawDigits.replace(/\D/g, "");
  if (digits.length !== 18) return null;
  return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 7)}.${digits.slice(
    7,
    10
  )}.${digits.slice(10, 13)}-${digits.slice(13, 17)}.${digits.slice(17, 18)}`;
}

function isPbbSectionHeader(candidate: string | null): boolean {
  if (!candidate) return true;
  const upper = candidate.trim().toUpperCase();
  if (!upper) return true;
  return /^(?:LETAK\s+OBJEK|NAMA\s+DAN\s+ALAMA\w*|NAMA\s*(?:DAN\s+ALAMA\w*\s*)?(?:WAJIB\s*)?PAJAK|OBJEK\s+PAJAK|NPWP|NO\.?\s*SPPT|LUAS\s*\(|KELAS\s*\||NJOP\b)/.test(
    upper
  );
}

function getPbbField(
  lines: string[],
  labelPattern: RegExp,
  fuzzyLabels: string[],
  mode: ExtractionMode
): string | null {
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(labelPattern);
    if (match?.[1]?.trim() && !isPbbSectionHeader(match[1])) {
      return match[1].trim();
    }
    if (
      mode === "HYBRID" &&
      match &&
      !match[1]?.trim() &&
      i + 1 < lines.length &&
      lines[i + 1].trim() &&
      !isPbbSectionHeader(lines[i + 1])
    ) {
      return lines[i + 1].trim();
    }
  }

  if (mode === "HYBRID" && fuzzyLabels.length > 0) {
    const fuzzy = findLineByFuzzyLabel(lines, fuzzyLabels);
    const val = extractWithCrossLineFallback(fuzzy);
    if (val && !isPbbSectionHeader(val)) {
      return val;
    }
  }

  return null;
}

export function extractPbbInformation(
  rawText: string,
  mode: ExtractionMode = "HYBRID"
): PbbExtractionResult {
  const warnings: string[] = [];

  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const text = lines.join("\n");
  const dateRoles = classifyDateRoles(text, "PBB");

  // 1. NOP (Nomor Objek Pajak) 18 digit
  let nop: string | null = null;
  const formattedNopMatch = text.match(
    /\b\d{2}[.\s,-]?\d{2}[.\s,-]?\d{3}[.\s,-]?\d{3}[.\s,-]?\d{3}[-.,\s]?\d{4}[.\s,-]?\d\b/
  );
  if (formattedNopMatch) {
    nop = formatNop18Digits(formattedNopMatch[0]);
  }
  if (!nop) {
    const plainNopMatch = text.match(/\b\d{18}\b/);
    if (plainNopMatch) nop = formatNop18Digits(plainNopMatch[0]);
  }
  if (!nop && usesDigitNormalization(mode)) {
    if (mode === "HYBRID") {
      const fuzzyNop = findLineByFuzzyLabel(lines, [
        "NOP",
        "NO SPPT NOP",
        "NO. SPPT(NOP)",
        "NOMOR OBJEK PAJAK",
      ]);
      const rawNop = extractWithCrossLineFallback(fuzzyNop);
      if (rawNop) {
        nop = formatNop18Digits(normalizeOcrDigits(rawNop));
      }
      if (!nop && fuzzyNop) {
        const lineCandidates = [fuzzyNop.valuePart, fuzzyNop.line, fuzzyNop.nextLine].filter(Boolean) as string[];
        for (const cand of lineCandidates) {
          const denseDigits = normalizeOcrDigits(cand).replace(/\D/g, "");
          if (denseDigits.length >= 18) {
            nop = formatNop18Digits(denseDigits.slice(0, 18));
            if (nop) break;
          }
        }
      }
    }
    if (!nop) {
      const noisyFormattedNop = text.match(
        /\b[0-9OIlSBGZ]{2}[.\s,-]?[0-9OIlSBGZ]{2}[.\s,-]?[0-9OIlSBGZ]{3}[.\s,-]?[0-9OIlSBGZ]{3}[.\s,-]?[0-9OIlSBGZ]{3}[-.,\s]?[0-9OIlSBGZ]{4}[.\s,-]?[0-9OIlSBGZ]\b/i
      );
      if (noisyFormattedNop) {
        nop = formatNop18Digits(normalizeOcrDigits(noisyFormattedNop[0]));
      }
    }
  }

  // 2. Tahun Pajak
  let taxYear: string | null = null;
  const yearLine = lines.find((l) =>
    /(?:TAHUN\s+PAJAK|SPPT\s+PBB\s+TAHUN|PAJAK\s+TAHUN|PAJAK\s+BUMI.*TAHUN|SPPT\s+TAHUN)/i.test(
      l
    )
  );
  if (yearLine) {
    const ym = yearLine.match(/\b(20\d{2}|19\d{2})\b/);
    if (ym) {
      taxYear = ym[1];
    } else if (usesDigitNormalization(mode)) {
      const noisyY = normalizeOcrDigits(yearLine).match(/\b(20\d{2}|19\d{2})\b/);
      if (noisyY) taxYear = noisyY[1];
    }
  } else if (mode === "HYBRID") {
    const fuzzyYear = findLineByFuzzyLabel(lines, ["TAHUN PAJAK", "PBB TAHUN"]);
    const rawYear = extractWithCrossLineFallback(fuzzyYear);
    if (rawYear) {
      const ym = normalizeOcrDigits(rawYear).match(/\b(20\d{2}|19\d{2})\b/);
      if (ym) taxYear = ym[1];
    }
    if (!taxYear) {
      const anyYearLine = lines.find((l) => /TAHUN/i.test(l));
      if (anyYearLine) {
        const ym = normalizeOcrDigits(anyYearLine).match(/\b(20\d{2}|19\d{2})\b/);
        if (ym) taxYear = ym[1];
      }
    }
  }

  // 3. Nama Wajib Pajak
  const taxpayerName = getPbbField(
    lines,
    /^(?:NAMA\s+(?:DAN\s+ALAMAT\s+)?WAJIB\s+PAJAK|WAJIB\s+PAJAK|NAMA\s+WP)\s*[:.]?\s*(.*)$/i,
    ["NAMA WAJIB PAJAK", "NAMA DAN ALAMAT WAJIB PAJAK", "WAJIB PAJAK", "NAMA WP"],
    mode
  );

  // 4. Letak Objek Pajak
  const rawObjAddr = getPbbField(
    lines,
    /^(?:LETAK\s+OBJEK\s+PAJAK|OBJEK\s+PAJAK|ALAMAT\s+OP)\s*[:.]?\s*(.*)$/i,
    ["LETAK OBJEK PAJAK", "OBJEK PAJAK", "ALAMAT OBJEK"],
    mode
  );
  const objectAddress = rawObjAddr ? cleanAddress(rawObjAddr) : null;

  // 5. Nominal PBB Terhutang
  let taxAmount = getPbbField(
    lines,
    /^(?:(?:PAJAK\s+BUMI\s+DAN\s+BANGUNAN\s+)?YANG\s+HARUS\s+DIBAYAR|PBB\s+YANG\s+HARUS\s+DIBAYAR|PAJAK\s+TERHUTANG)\s*(?:\(\s*R[pP]\s*\))?\s*[:.]?\s*(.*)$/i,
    [
      "PBB YANG HARUS DIBAYAR",
      "PAJAK BUMI DAN BANGUNAN YANG HARUS DIBAYAR",
      "YANG HARUS DIBAYAR",
      "PAJAK TERHUTANG",
    ],
    mode
  );
  if (taxAmount && /^\d[\d.]{3,}$/.test(taxAmount.trim())) {
    taxAmount = `Rp ${taxAmount.trim()}`;
  }

  // 6. Tanggal Penetapan / Terbit (NON_EXPIRY_DATE — dipisahkan agar tidak tertukar jatuh tempo)
  let issueDate: string | null = null;
  const issueIdx = lines.findIndex((l) =>
    /(?:DITETAPKAN|T(?:GL|ANGGAL)\s*(?:TERBIT|PENETAPAN|CETAK))\b/i.test(l)
  );
  if (issueIdx !== -1) {
    issueDate = findDate(lines[issueIdx], mode);
    if (!issueDate && mode === "HYBRID" && issueIdx + 1 < lines.length) {
      issueDate = findDate(lines[issueIdx + 1], mode);
    }
  } else if (mode === "HYBRID") {
    const fuzzyIssue = findLineByFuzzyLabel(lines, [
      "DITETAPKAN TANGGAL",
      "DITETAPKAN",
      "TANGGAL TERBIT",
      "TANGGAL PENETAPAN",
    ]);
    if (fuzzyIssue) {
      issueDate =
        findDate(fuzzyIssue.valuePart, mode) ??
        findDate(fuzzyIssue.line, mode) ??
        (fuzzyIssue.nextLine ? findDate(fuzzyIssue.nextLine, mode) : null);
    }
    if (!issueDate && dateRoles.best_by_role.NON_EXPIRY_DATE) {
      issueDate = dateRoles.best_by_role.NON_EXPIRY_DATE.iso_date;
    }
  }

  // 7. Tanggal Jatuh Tempo Pembayaran PBB
  let expiryDate: string | null = null;
  const dueIdx = lines.findIndex((l) =>
    /(?:T(?:GL|ANGGAL)\s*JATUH\s*TEMPO|JATUH\s*TEMPO(?:\s*PEMBAYARAN)?|BATAS\s*PEMBAYARAN)\s*[:.]?/i.test(
      l
    )
  );
  if (dueIdx !== -1) {
    expiryDate = findDate(lines[dueIdx], mode);
    if (!expiryDate && mode === "HYBRID" && dueIdx + 1 < lines.length) {
      expiryDate = findDate(lines[dueIdx + 1], mode);
    }
  } else if (mode === "HYBRID") {
    const fuzzyDue = findLineByFuzzyLabel(lines, [
      "TGL JATUH TEMPO",
      "TANGGAL JATUH TEMPO",
      "JATUH TEMPO PEMBAYARAN",
      "BATAS PEMBAYARAN",
    ]);
    if (fuzzyDue) {
      expiryDate =
        findDate(fuzzyDue.valuePart, mode) ??
        findDate(fuzzyDue.line, mode) ??
        (fuzzyDue.nextLine ? findDate(fuzzyDue.nextLine, mode) : null);
    }
  }

  if (!expiryDate && mode === "HYBRID") {
    if (dateRoles.best_by_role.PBB_ANNUAL_DUE) {
      expiryDate = dateRoles.best_by_role.PBB_ANNUAL_DUE.iso_date;
    } else {
      // Pilih tanggal yang bukan tanggal penetapan/cetak
      const nonIssueDate = dateRoles.candidates.find(
        (c) => c.predicted_role !== "NON_EXPIRY_DATE" && c.iso_date !== issueDate
      );
      if (nonIssueDate) expiryDate = nonIssueDate.iso_date;
    }
  }

  if (!nop) {
    warnings.push("Nomor Objek Pajak (NOP 18 digit) belum berhasil dikenali.");
  }
  if (!taxpayerName) {
    warnings.push("Nama Wajib Pajak belum berhasil dikenali.");
  }
  if (!expiryDate) {
    warnings.push("Tanggal jatuh tempo SPPT PBB belum berhasil dikenali.");
  }

  return {
    documentType: "PBB",
    extractionMode: mode,
    nop,
    taxYear,
    taxpayerName,
    objectAddress,
    taxAmount,
    issueDate,
    expiryDate,
    dateRoleConfidence: dateRoles.overall_confidence || null,
    dateRoleDetails: dateRoles,
    warnings,
  };
}

// ==========================================
// UNIFIED EXTRACTOR DISPATCHER (SIM, STNK, PBB)
// ==========================================

export function extractDocumentInformation(
  rawText: string,
  documentType: "SIM" | "STNK" | "PBB",
  mode: ExtractionMode = "HYBRID"
): DocumentExtractionResult {
  switch (documentType) {
    case "SIM":
      return extractSimInformation(rawText, mode);
    case "STNK":
      return extractStnkInformation(rawText, mode);
    case "PBB":
      return extractPbbInformation(rawText, mode);
    default:
      return extractSimInformation(rawText, mode);
  }
}
