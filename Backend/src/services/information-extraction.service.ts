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
  warnings: string[];
}

export interface KtpExtractionResult {
  documentType: "KTP";
  extractionMode?: ExtractionMode;
  nik: string | null;
  fullName: string | null;
  placeOfBirth: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  address: string | null;
  religion: string | null;
  maritalStatus: string | null;
  occupation: string | null;
  nationality: string | null;
  expiryDate: null;
  validUntilNote: string;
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
  warnings: string[];
}

export type DocumentExtractionResult =
  | SimExtractionResult
  | KtpExtractionResult
  | StnkExtractionResult;

// ==========================================
// ALGORITMA LEVENSHTEIN DISTANCE & SIMILARITY
// Sesuai Persamaan (2.2) & (2.3) Bab II Proposal
// ==========================================

export const FUZZY_SIMILARITY_THRESHOLD = 0.75;

/**
 * Menghitung jarak edit minimum (insersi, delesi, substitusi) antara dua string
 * menggunakan algoritma pemrograman dinamis (Wagner-Fischer).
 * Sesuai Persamaan (2.2) pada Bab II.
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
        dp[i - 1][j] + 1,      // Delesi
        dp[i][j - 1] + 1,      // Insersi
        dp[i - 1][j - 1] + cost // Substitusi
      );
    }
  }

  return dp[m][n];
}

/**
 * Menghitung rasio kemiripan ternormalisasi (0.00 s.d. 1.00) antara dua string.
 * Similarity(a, b) = 1 - lev(a, b) / max(|a|, |b|)
 * Sesuai Persamaan (2.3) pada Bab II.
 */
export function calculateStringSimilarity(a: string, b: string): number {
  const s = a.toUpperCase().trim();
  const t = b.toUpperCase().trim();

  const maxLen = Math.max(s.length, t.length);
  if (maxLen === 0) return 1.0;

  const dist = levenshteinDistance(s, t);
  return Math.round((1 - dist / maxLen) * 1000) / 1000;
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
  matchedLabel: string;
  similarity: number;
}

/**
 * Mencari baris pada teks OCR yang memiliki label mirip dengan salah satu targetLabels
 * menggunakan Levenshtein Distance (ambang batas default >= 0.75).
 * Menangani kasus salah baca karakter OCR pada label (misal "N4MA", "8ERLAKU HING6A",
 * "N0M0R REGISTRASI", "TEMPAT/T6L LAHIR") baik dengan maupun tanpa titik dua (:).
 */
export function findLineByFuzzyLabel(
  lines: string[],
  targetLabels: string[],
  threshold: number = FUZZY_SIMILARITY_THRESHOLD
): FuzzyLabelMatch | null {
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];

    // 1. Jika baris memiliki pemisah ':' atau ';'
    const sepMatch = line.match(/^([^:：;]{2,40})[:：;]\s*(.*)$/);
    if (sepMatch) {
      const rawLeft = sepMatch[1].replace(/^\s*\d+\s*[.)]\s*/, "").trim();
      const rightVal = sepMatch[2].trim();
      const normLeft = normalizeLabelForCompare(rawLeft);

      for (const target of targetLabels) {
        const normTarget = normalizeLabelForCompare(target);
        const sim = calculateStringSimilarity(normLeft, normTarget);
        if (sim >= threshold) {
          return {
            line,
            index: idx,
            valuePart: rightVal,
            matchedLabel: target,
            similarity: sim,
          };
        }
      }
    }

    // 2. Pencocokan berbasis jendela kata (sliding token window) pada awal/tengah baris
    const strippedLine = line.replace(/^\s*\d+\s*[.)]\s*/, "").trim();
    const tokens = strippedLine.split(/\s+/);

    for (const target of targetLabels) {
      const normTarget = normalizeLabelForCompare(target);
      const targetTokenCount = normTarget.split(/\s+/).length;

      // Uji jendela kata dari awal baris (atau mulai indeks 0..2 jika ada noise di awal)
      const maxStart = Math.min(2, Math.max(0, tokens.length - targetTokenCount));
      for (let start = 0; start <= maxStart; start++) {
        for (const winLen of [targetTokenCount, targetTokenCount + 1]) {
          if (start + winLen > tokens.length) continue;
          const candidateTokens = tokens.slice(start, start + winLen);
          const candidateStr = normalizeLabelForCompare(candidateTokens.join(" "));
          const sim = calculateStringSimilarity(candidateStr, normTarget);

          if (sim >= threshold) {
            const remainderTokens = tokens.slice(start + winLen);
            const valuePart = remainderTokens
              .join(" ")
              .replace(/^[:：;.,\-]+\s*/, "")
              .trim();
            return {
              line,
              index: idx,
              valuePart,
              matchedLabel: target,
              similarity: sim,
            };
          }
        }
      }
    }
  }

  return null;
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
 * Mengoreksi substitusi karakter OCR yang sering tertukar pada sekuens angka
 * (misal 'O' -> '0', 'I'/'l' -> '1', 'Z' -> '2', 'S' -> '5', 'G' -> '6', 'B' -> '8').
 * Digunakan pada mode BASELINE_NORM dan HYBRID (Studi Ablasi Bab III).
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
 * Menyamarkan atribut identitas sensitif (NIK 16 digit, nomor SIM, dan detail alamat)
 * pada raw_text sebelum disimpan ke tabel log extraction_results sesuai prinsip
 * minimisasi data UU PDP No. 27 Tahun 2022.
 */
export function redactSensitiveRawText(rawText: string): string {
  return rawText
    .replace(/\b(\d{4})\d{8}(\d{4})\b/g, "$1********$2")
    .replace(/\b(\d{4})-(\d{4})-(\d{6})\b/g, "$1-****-***$3".slice(0, 16))
    .replace(
      /^(\s*(?:ALAMAT|ADDRESS)\s*[:.]?\s*)(.+)$/gim,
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

  // Format 1: DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY
  const numMatch = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (numMatch) {
    return formatIsoDate(Number(numMatch[3]), Number(numMatch[2]), Number(numMatch[1]));
  }

  // Format 2: YYYY-MM-DD
  const isoMatch = trimmed.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (isoMatch) {
    return formatIsoDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  }

  // Format 3: DD MMMM YYYY (e.g. 15 AUG 2028, 15 AGS / AUG 2028, 17 AGUSTUS 1990)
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
  // Cek format tanggal berbasis teks (misal 15 AUG 2028 atau 17 AGUSTUS 1990)
  const textMonthMatch = value.match(
    /\b(\d{1,2})\s+([A-Za-z]{3,9}(?:\s*[\/&]\s*[A-Za-z]{3,9})?)\s+(\d{4})\b/
  );
  if (textMonthMatch) {
    const normalized = normalizeDate(textMonthMatch[0]);
    if (normalized) return normalized;
  }

  // Cek format numerik DD-MM-YYYY atau DD/MM/YYYY
  const numMatch = value.match(/\b\d{1,2}[./-]\d{1,2}[./-]\d{4}\b/);
  if (numMatch) {
    const normalized = normalizeDate(numMatch[0]);
    if (normalized) return normalized;
  }

  // Cek format ISO YYYY-MM-DD
  const isoMatch = value.match(/\b\d{4}[./-]\d{1,2}[./-]\d{1,2}\b/);
  if (isoMatch) {
    const normalized = normalizeDate(isoMatch[0]);
    if (normalized) return normalized;
  }

  // Pada mode BASELINE_NORM dan HYBRID, koreksi token tanggal yang mengalami salah baca karakter ke angka
  // misal "16-O6-2O28" atau "O1-O7-1977"
  if (usesDigitNormalization(mode)) {
    const noisyDateToken = value.match(
      /\b[0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{4}\b/i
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

// ==========================================
// 1. EKSTRAKSI SURAT IZIN MENGEMUDI (SIM)
// ==========================================

function extractSimNumber(
  text: string,
  mode: ExtractionMode = "HYBRID"
): string | null {
  // Format terkelompok 14 digit (XXXX-XXXX-XXXXXX)
  const match = text.match(/\b\d{4}-\d{4}-\d{6}\b/);
  if (match) return match[0];

  // Alternatif nomor SIM 14 digit bersambung atau format 12-16 digit numerik (termasuk SIM format NIK 16 digit)
  const fallback14 = text.match(/\b\d{14}\b/);
  if (fallback14) {
    const num = fallback14[0];
    return `${num.slice(0, 4)}-${num.slice(4, 8)}-${num.slice(8)}`;
  }

  const fallback12to16 = text.match(/\b\d{12,16}\b/);
  if (fallback12to16) {
    return fallback12to16[0];
  }

  // Mode BASELINE_NORM dan HYBRID: tangani salah baca karakter angka pada nomor SIM (misal 3242-77O7-OOOO31)
  if (usesDigitNormalization(mode)) {
    const noisyMatch = text.match(
      /\b[0-9OIlSBG]{4}-[0-9OIlSBG]{4}-[0-9OIlSBG]{6}\b/i
    );
    if (noisyMatch) {
      const cleaned = normalizeOcrDigits(noisyMatch[0]);
      if (/^\d{4}-\d{4}-\d{6}$/.test(cleaned)) {
        return cleaned;
      }
    }

    const noisyDigits = text.match(/\b[0-9OIlSBG]{12,16}\b/i);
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

/**
 * Mengekstrak golongan SIM sesuai Pasal 3 Perpol Nomor 5 Tahun 2021:
 * SIM A, SIM A UMUM, SIM B I, SIM B I UMUM, SIM B II, SIM B II UMUM,
 * SIM C, SIM C I, SIM C II, SIM D, dan SIM D I.
 */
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
    const fuzzyHeader = findLineByFuzzyLabel(lines, [
      "SURAT IZIN MENGEMUDI",
      "DRIVING LICENSE",
    ]);
    if (fuzzyHeader && fuzzyHeader.valuePart) {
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

  // 1. Nama pemilik: baris bernomor 1. atau label NAMA
  let fullName: string | null = null;
  const nameLine = lines.find((line) => /^\s*1\s*[.)]\s*/.test(line));
  if (nameLine) {
    fullName = nameLine.replace(/^\s*1\s*[.)]\s*/, "").trim() || null;
  } else if (mode === "HYBRID") {
    const fuzzyName = findLineByFuzzyLabel(lines, ["NAMA", "NAMA LENGKAP"]);
    if (fuzzyName?.valuePart) {
      fullName = fuzzyName.valuePart;
    }
  }

  // 2. Tempat dan tanggal lahir: baris bernomor 2. atau label TEMPAT/TGL LAHIR
  let birthLine = lines.find((line) => /^\s*2\s*[.)]\s*/.test(line)) ?? null;
  let birthValue = birthLine ? birthLine.replace(/^\s*2\s*[.)]\s*/, "") : null;

  if (!birthValue && mode === "HYBRID") {
    const fuzzyBirth = findLineByFuzzyLabel(lines, [
      "TEMPAT TGL LAHIR",
      "TEMPAT/TGL LAHIR",
      "TTL",
    ]);
    if (fuzzyBirth?.valuePart) {
      birthValue = fuzzyBirth.valuePart;
    }
  }

  let placeOfBirth: string | null = null;
  let dateOfBirth: string | null = null;

  if (birthValue) {
    dateOfBirth = findDate(birthValue, mode);

    const dateMatch = birthValue.match(
      /\b[0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{4}\b/i
    );
    if (dateMatch && dateMatch.index !== undefined) {
      placeOfBirth =
        birthValue.slice(0, dateMatch.index).replace(/[,;\s]+$/, "").trim() || null;
    }
  }

  // 3. Masa berlaku: regex eksak terlebih dahulu, lalu Levenshtein + heuristik pada mode HYBRID
  let expiryDate: string | null = null;
  const expiryLine = lines.find((line) =>
    /berlaku|hingga|expiry|expiration|valid\s*(?:until|through)|s\/d/i.test(line)
  );

  if (expiryLine) {
    expiryDate = findDate(expiryLine, mode);
  }

  if (!expiryDate && mode === "HYBRID") {
    const fuzzyExpiry = findLineByFuzzyLabel(lines, [
      "BERLAKU HINGGA",
      "BERLAKU S/D",
      "MASA BERLAKU",
      "BERLAKU SAMPAI",
    ]);
    if (fuzzyExpiry) {
      expiryDate =
        findDate(fuzzyExpiry.valuePart, mode) ?? findDate(fuzzyExpiry.line, mode);
    }
  }

  // Heuristik posisi bawah untuk SIM (hanya pada mode HYBRID jika label rusak parah)
  if (!expiryDate && mode === "HYBRID") {
    for (let i = lines.length - 1; i >= 0; i--) {
      const candidateDate = findDate(lines[i], mode);
      if (candidateDate && candidateDate !== dateOfBirth) {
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

  // 4. Jenis kelamin
  const genderLine =
    lines.find((line) => /\b(pria|laki-laki|wanita|perempuan)\b/i.test(line)) ?? "";

  let gender: string | null = null;
  if (/\b(pria|laki-laki)\b/i.test(genderLine)) {
    gender = "Laki-laki";
  } else if (/\b(wanita|perempuan)\b/i.test(genderLine)) {
    gender = "Perempuan";
  }

  // 5. Pekerjaan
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

  // 6. Alamat
  let address = extractFieldLine(lines, /^\s*(?:alamat|address)\s*[:：]/i);

  if (!address && mode === "HYBRID") {
    const fuzzyAddr = findLineByFuzzyLabel(lines, ["ALAMAT", "ADDRESS"]);
    if (fuzzyAddr?.valuePart) {
      address = cleanAddress(fuzzyAddr.valuePart);
    }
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

      address = addressParts.length
        ? cleanAddress(addressParts.join(", "))
        : null;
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
// 2. EKSTRAKSI KARTU TANDA PENDUDUK (KTP-el)
// ==========================================

function getKtpField(
  lines: string[],
  labelPattern: RegExp,
  fuzzyLabels: string[],
  mode: ExtractionMode
): string | null {
  for (const line of lines) {
    const match = line.match(labelPattern);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  if (mode === "HYBRID" && fuzzyLabels.length > 0) {
    const fuzzy = findLineByFuzzyLabel(lines, fuzzyLabels);
    if (fuzzy?.valuePart) {
      return fuzzy.valuePart;
    }
  }

  return null;
}

export function extractKtpInformation(
  rawText: string,
  mode: ExtractionMode = "HYBRID"
): KtpExtractionResult {
  const warnings: string[] = [];

  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map(cleanLine)
    .filter(Boolean);

  const text = lines.join("\n");

  // 1. NIK terdiri dari 16 digit angka
  let nik: string | null = null;
  const nikMatch = text.match(/\b(?:NIK\s*[:.]?\s*)?(\d{16})\b/i);
  if (nikMatch?.[1]) {
    nik = nikMatch[1];
  } else if (usesDigitNormalization(mode)) {
    if (mode === "HYBRID") {
      const fuzzyNik = findLineByFuzzyLabel(lines, ["NIK"]);
      if (fuzzyNik?.valuePart) {
        const cleanedDigits = normalizeOcrDigits(fuzzyNik.valuePart).replace(/\s+/g, "");
        const m16 = cleanedDigits.match(/\b\d{16}\b/);
        if (m16) nik = m16[0];
      }
    }
    if (!nik) {
      const noisyNik = text.match(/\b[0-9OIlSBG]{16}\b/);
      if (noisyNik) {
        const candidate = normalizeOcrDigits(noisyNik[0]);
        if (/^\d{16}$/.test(candidate)) nik = candidate;
      }
    }
  }

  // 2. Nama
  const fullName = getKtpField(
    lines,
    /^NAMA\s*[:.]\s*(.+)$/i,
    ["NAMA"],
    mode
  );

  // 3. Tempat dan tanggal lahir
  let birthValue: string | null = null;
  const birthLine = lines.find((line) =>
    /(?:TEMPAT|T4)\s*[/ ]?\s*(?:TGL|TANGGAL)\s*LAHIR\s*[:.]/i.test(line)
  );

  if (birthLine) {
    birthValue = birthLine
      .replace(
        /^.*?(?:TEMPAT|T4)\s*[/ ]?\s*(?:TGL|TANGGAL)\s*LAHIR\s*[:.]?\s*/i,
        ""
      )
      .trim();
  } else if (mode === "HYBRID") {
    const fuzzyBirth = findLineByFuzzyLabel(lines, [
      "TEMPAT/TGL LAHIR",
      "TEMPAT TGL LAHIR",
      "TEMPAT TANGGAL LAHIR",
    ]);
    if (fuzzyBirth?.valuePart) {
      birthValue = fuzzyBirth.valuePart;
    }
  }

  let placeOfBirth: string | null = null;
  let dateOfBirth: string | null = null;

  if (birthValue) {
    dateOfBirth = findDate(birthValue, mode);

    const dateMatch = birthValue.match(
      /\b[0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{1,2}[./-][0-9OIlSBG]{4}\b/i
    );
    if (dateMatch?.index !== undefined) {
      placeOfBirth =
        birthValue.slice(0, dateMatch.index).replace(/[,;\s]+$/, "").trim() || null;
    }
  }

  // 4. Jenis kelamin
  let gender: string | null = null;
  let genderRaw = getKtpField(
    lines,
    /^JENIS\s*KELAMIN\s*[:.]\s*(.+)$/i,
    ["JENIS KELAMIN"],
    mode
  );

  if (genderRaw) {
    if (/LAKI[\s-]*LAKI|PRIA/i.test(genderRaw)) {
      gender = "Laki-laki";
    } else if (/PEREMPUAN|WANITA/i.test(genderRaw)) {
      gender = "Perempuan";
    }
  }

  // 5. Alamat & rincian
  const address = getKtpField(lines, /^ALAMAT\s*[:.]\s*(.+)$/i, ["ALAMAT"], mode);
  const religion = getKtpField(lines, /^AGAMA\s*[:.]\s*(.+)$/i, ["AGAMA"], mode);
  const maritalStatus = getKtpField(
    lines,
    /^STATUS\s*PERKAWINAN\s*[:.]\s*(.+)$/i,
    ["STATUS PERKAWINAN"],
    mode
  );
  const occupation = getKtpField(
    lines,
    /^PEKERJAAN\s*[:.]\s*(.+)$/i,
    ["PEKERJAAN"],
    mode
  );
  const nationality = getKtpField(
    lines,
    /^KEWARGANEGARAAN\s*[:.]\s*(.+)$/i,
    ["KEWARGANEGARAAN"],
    mode
  );

  if (!nik) {
    warnings.push("NIK belum berhasil dikenali. Pastikan 16 digit NIK terbaca jelas.");
  }
  if (!fullName) {
    warnings.push("Nama lengkap belum berhasil dikenali.");
  }
  if (!dateOfBirth) {
    warnings.push("Tanggal lahir belum berhasil dikenali.");
  }

  return {
    documentType: "KTP",
    extractionMode: mode,
    nik,
    fullName,
    placeOfBirth,
    dateOfBirth,
    gender,
    address,
    religion,
    maritalStatus,
    occupation,
    nationality: nationality ?? "WNI",
    expiryDate: null,
    validUntilNote: "SEUMUR HIDUP",
    warnings,
  };
}

// ==========================================
// 3. EKSTRAKSI SURAT TANDA NOMOR KENDARAAN (STNK)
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

  // 1. Ekstraksi Nomor Registrasi / Plat Polisi (misal: D 1234 ABC, B 5678 XYZ)
  let plateNumber: string | null = null;
  const plateLine = lines.find((l) =>
    /NOMOR\s+REGISTRASI|NO\.?\s*POLISI|NO\.?\s*REGISTRASI/i.test(l)
  );

  if (plateLine) {
    const m = plateLine.match(
      /(?:NOMOR\s+REGISTRASI|NO\.?\s*POLISI|NO\.?\s*REGISTRASI)\s*[:.]?\s*([A-Z]{1,2}\s*\d{1,4}\s*[A-Z]{1,3})/i
    );
    if (m) plateNumber = m[1].replace(/\s+/g, " ").trim().toUpperCase();
  }

  if (!plateNumber && mode === "HYBRID") {
    const fuzzyPlate = findLineByFuzzyLabel(lines, [
      "NOMOR REGISTRASI",
      "NO REGISTRASI",
      "NO POLISI",
    ]);
    if (fuzzyPlate?.valuePart) {
      const m = fuzzyPlate.valuePart.match(
        /\b([A-Z]{1,2})\s*(\d{1,4})\s*([A-Z]{1,3})\b/i
      );
      if (m) {
        plateNumber = `${m[1].toUpperCase()} ${m[2]} ${m[3].toUpperCase()}`;
      }
    }

    if (!plateNumber) {
      const standalonePlate = text.match(
        /\b([A-Z]{1,2})\s+(\d{1,4})\s+([A-Z]{1,3})\b/
      );
      if (standalonePlate) {
        plateNumber = `${standalonePlate[1]} ${standalonePlate[2]} ${standalonePlate[3]}`;
      }
    }
  }

  // 2. Nama Pemilik
  let ownerName: string | null = null;
  const nameLine = lines.find((l) => /NAMA\s+PEMILIK\s*[:.]/i.test(l));
  if (nameLine) {
    const m = nameLine.match(/NAMA\s+PEMILIK\s*[:.]?\s*(.+)$/i);
    if (m?.[1]?.trim()) ownerName = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyOwner = findLineByFuzzyLabel(lines, ["NAMA PEMILIK"]);
    if (fuzzyOwner?.valuePart) ownerName = fuzzyOwner.valuePart;
  }

  // 3. Alamat Pemilik
  let address: string | null = null;
  const addrLine = lines.find((l) => /^ALAMAT\s*[:.]/i.test(l));
  if (addrLine) {
    const m = addrLine.match(/^ALAMAT\s*[:.]?\s*(.+)$/i);
    if (m?.[1]?.trim()) address = cleanAddress(m[1]);
  } else if (mode === "HYBRID") {
    const fuzzyAddr = findLineByFuzzyLabel(lines, ["ALAMAT"]);
    if (fuzzyAddr?.valuePart) address = cleanAddress(fuzzyAddr.valuePart);
  }

  // 4. Merk / Tipe Kendaraan
  let brandType: string | null = null;
  const brandLine = lines.find((l) => /MERK\s*[\/&]\s*T(?:IPE|YPE)\s*[:.]/i.test(l));
  if (brandLine) {
    const m = brandLine.match(/MERK\s*[\/&]\s*T(?:IPE|YPE)\s*[:.]?\s*(.+)$/i);
    if (m?.[1]?.trim()) brandType = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyBrand = findLineByFuzzyLabel(lines, ["MERK / TYPE", "MERK / TIPE", "MERK TYPE"]);
    if (fuzzyBrand?.valuePart) brandType = fuzzyBrand.valuePart;
  }

  // 5. Jenis / Model Kendaraan
  let vehicleType: string | null = null;
  const modelLine = lines.find((l) => /JENIS\s*[\/&]\s*MODEL\s*[:.]/i.test(l));
  if (modelLine) {
    const m = modelLine.match(/JENIS\s*[\/&]\s*MODEL\s*[:.]?\s*(.+)$/i);
    if (m?.[1]?.trim()) vehicleType = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyModel = findLineByFuzzyLabel(lines, ["JENIS / MODEL", "JENIS MODEL"]);
    if (fuzzyModel?.valuePart) vehicleType = fuzzyModel.valuePart;
  }

  // 6. Tahun Pembuatan
  let manufactureYear: string | null = null;
  const yearLine = lines.find((l) => /TAHUN\s+PEMBUATAN\s*[:.]/i.test(l));
  if (yearLine) {
    const m = yearLine.match(/TAHUN\s+PEMBUATAN\s*[:.]?\s*(\d{4})/i);
    if (m?.[1]) manufactureYear = m[1];
  } else if (mode === "HYBRID") {
    const fuzzyYear = findLineByFuzzyLabel(lines, ["TAHUN PEMBUATAN"]);
    if (fuzzyYear?.valuePart) {
      const m = normalizeOcrDigits(fuzzyYear.valuePart).match(/\b(\d{4})\b/);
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
    if (fuzzyCyl?.valuePart) cylinderCapacity = fuzzyCyl.valuePart;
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
    if (fuzzyFrame?.valuePart) {
      frameNumber = fuzzyFrame.valuePart.split(/\s+/)[0].toUpperCase();
    }
  }

  // 9. Nomor Mesin
  let engineNumber: string | null = null;
  const engineLine = lines.find((l) => /(?:NOMOR\s+MESIN|NO\.?\s*MESIN)\s*[:.]/i.test(l));
  if (engineLine) {
    const m = engineLine.match(/(?:NOMOR\s+MESIN|NO\.?\s*MESIN)\s*[:.]?\s*([A-Z0-9\-]+)/i);
    if (m?.[1]) engineNumber = m[1].trim().toUpperCase();
  } else if (mode === "HYBRID") {
    const fuzzyEngine = findLineByFuzzyLabel(lines, ["NOMOR MESIN", "NO MESIN"]);
    if (fuzzyEngine?.valuePart) {
      engineNumber = fuzzyEngine.valuePart.split(/\s+/)[0].toUpperCase();
    }
  }

  // 10. Warna Kendaraan
  let color: string | null = null;
  const colorLine = lines.find((l) => /^WARNA\s*[:.]/i.test(l));
  if (colorLine) {
    const m = colorLine.match(/^WARNA\s*[:.]?\s*([A-Z\s]+)$/i);
    if (m?.[1]) color = m[1].trim();
  } else if (mode === "HYBRID") {
    const fuzzyColor = findLineByFuzzyLabel(lines, ["WARNA"]);
    if (fuzzyColor?.valuePart) color = fuzzyColor.valuePart;
  }

  // 11. Tanggal Pajak Tahunan (PKB / Jatuh Tempo Pajak)
  let annualDueDate: string | null = null;
  const pkbLine = lines.find((l) =>
    /(?:TANGGAL\s*PEMBAYARAN|JATUH\s*TEMPO|MASA\s*PAJAK|PKB|TETAPAN)\s*[:.]/i.test(l)
  );
  if (pkbLine) {
    annualDueDate = findDate(pkbLine, mode);
  } else if (mode === "HYBRID") {
    const fuzzyPkb = findLineByFuzzyLabel(lines, [
      "JATUH TEMPO PAJAK",
      "JATUH TEMPO PKB",
      "MASA PAJAK PKB",
      "TANGGAL PEMBAYARAN",
      "BERLAKU PKB",
    ]);
    if (fuzzyPkb) {
      annualDueDate =
        findDate(fuzzyPkb.valuePart, mode) ?? findDate(fuzzyPkb.line, mode);
    }
  }

  // 12. Tanggal Berlaku STNK 5 Tahun (Berlaku Sampai)
  let expiryDate: string | null = null;
  const expiryLine = lines.find((l) =>
    /(?:BERLAKU\s*SAMPAI|MASA\s*BERLAKU\s*STNK)\s*[:.]/i.test(l)
  );
  if (expiryLine) {
    expiryDate = findDate(expiryLine, mode);
  } else if (mode === "HYBRID") {
    const fuzzyExp = findLineByFuzzyLabel(lines, [
      "BERLAKU SAMPAI",
      "MASA BERLAKU STNK",
      "BERLAKU S/D",
    ]);
    if (fuzzyExp) {
      expiryDate =
        findDate(fuzzyExp.valuePart, mode) ?? findDate(fuzzyExp.line, mode);
    }
  }

  // Heuristik dua tanggal STNK & penurunan otomatis tanggal pajak tahunan (PKB) dari masa berlaku 5 tahunan
  if (mode === "HYBRID" && (!annualDueDate || !expiryDate)) {
    const datesFound: string[] = [];
    for (const line of lines) {
      const d = findDate(line, mode);
      if (d && !datesFound.includes(d)) {
        datesFound.push(d);
      }
    }

    if (datesFound.length >= 2) {
      datesFound.sort();
      // Tanggal yang lebih dekat adalah jatuh tempo pajak tahunan (PKB)
      if (!annualDueDate) annualDueDate = datesFound[0];
      // Tanggal yang lebih jauh (5 tahun) adalah masa berlaku plat/STNK
      if (!expiryDate) expiryDate = datesFound[datesFound.length - 1];
    } else if (datesFound.length === 1) {
      if (!expiryDate) expiryDate = datesFound[0];
    }

    // Apabila hanya tanggal masa berlaku 5 tahunan STNK yang tercetak pada lembar yang dipindai,
    // turunkan tanggal jatuh tempo pengesahan/pajak tahunan (annualDueDate) menggunakan tanggal
    // dan bulan (MM-DD) yang sama pada siklus tahun berjalan/berikutnya.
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
  if (!expiryDate) {
    warnings.push("Masa berlaku STNK 5 tahun belum berhasil dikenali.");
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
    warnings,
  };
}

// ==========================================
// UNIFIED EXTRACTOR DISPATCHER (3 DOKUMEN)
// ==========================================

export function extractDocumentInformation(
  rawText: string,
  documentType: "KTP" | "SIM" | "STNK",
  mode: ExtractionMode = "HYBRID"
): DocumentExtractionResult {
  switch (documentType) {
    case "KTP":
      return extractKtpInformation(rawText, mode);
    case "SIM":
      return extractSimInformation(rawText, mode);
    case "STNK":
      return extractStnkInformation(rawText, mode);
    default:
      return extractSimInformation(rawText, mode);
  }
}
