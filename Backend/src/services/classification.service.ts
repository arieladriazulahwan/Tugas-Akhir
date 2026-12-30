export type DocumentType = "SIM" | "STNK" | "PBB";

export type DateRoleClass =
  | "PBB_ANNUAL_DUE"
  | "STNK_PKB_ANNUAL"
  | "FIVE_YEAR_EXPIRY"
  | "NON_EXPIRY_DATE";

export interface ClassificationResult {
  predicted_type: DocumentType;
  confidence_score: number;
  needs_manual_selection: boolean;
  scores: Record<DocumentType, number>;
}

export interface LifetimeDocumentDetection {
  is_lifetime_document: boolean;
  detected_type: "KTP_SEUMUR_HIDUP" | null;
  matched_markers: string[];
  message: string | null;
}

export interface DateRoleCandidate {
  raw_token: string;
  iso_date: string;
  line_index: number;
  context_line: string;
  predicted_role: DateRoleClass;
  confidence: number;
  needs_manual_selection: boolean;
  scores: Record<DateRoleClass, number>;
}

export interface DateRoleClassificationResult {
  overall_confidence: number;
  needs_manual_selection: boolean;
  threshold: number;
  candidates: DateRoleCandidate[];
  best_by_role: Partial<Record<DateRoleClass, DateRoleCandidate>>;
}

interface FeatureRule {
  pattern: RegExp;
  weight: number;
}

const CLASSIFICATION_RULES: Record<DocumentType, FeatureRule[]> = {
  SIM: [
    { pattern: /SURAT\s+IZIN\s+MENGEMUDI/i, weight: 14 },
    { pattern: /DRIVING\s+LICEN[CS]E/i, weight: 10 },
    { pattern: /\b\d{4}-\d{4}-\d{6}\b/, weight: 12 },
    { pattern: /(?:SURAT\s+IZIN\s+MENGEMUDI|SIM)\s*([A-D](?:\s*I{1,2})?)/i, weight: 8 },
    { pattern: /KEPOLISIAN\s+NEGARA\s+REPUBLIK\s+INDONESIA/i, weight: 4 },
    { pattern: /KORLANTAS|POLRI|SATPAS/i, weight: 4 },
    { pattern: /\bPRIA\b|\bWANITA\b/i, weight: 3 },
  ],
  STNK: [
    { pattern: /SURAT\s+TANDA\s+NOMOR\s+KENDARAAN/i, weight: 14 },
    { pattern: /\bSTNK\b|\bSKPD\b|\bTNKB\b/i, weight: 10 },
    { pattern: /NOMOR\s+REGISTRASI|NO\.?\s*POLISI|\bNRKB\b/i, weight: 8 },
    { pattern: /NOMOR\s+RANGKA|NO\.?\s*RANGKA|\bVIN\b/i, weight: 8 },
    { pattern: /NOMOR\s+MESIN|NO\.?\s*MESIN/i, weight: 8 },
    { pattern: /MERK\s*[\/&]\s*T(?:IPE|YPE)/i, weight: 7 },
    { pattern: /\bPKB\b|\bSWDKLLJ\b|\bBBN[- ]?KB\b/i, weight: 8 },
    { pattern: /SAMSAT/i, weight: 6 },
    { pattern: /ISI\s+SILINDER|DAYA\s+LISTRIK/i, weight: 6 },
    { pattern: /TAHUN\s+PEMBUATAN/i, weight: 6 },
    { pattern: /\b[A-Z]{1,2}\s+\d{1,4}\s+[A-Z]{1,3}\b/, weight: 4 },
  ],
  PBB: [
    { pattern: /SURAT\s+PEMBERITAHUAN\s+PAJAK\s+TERHUTANG|\bSPPT\b/i, weight: 14 },
    { pattern: /PAJAK\s+BUMI\s+DAN\s+BANGUNAN|\bPBB(?:-P2)?\b/i, weight: 14 },
    { pattern: /\bNOP\b\s*[:.]?\s*\d{2}[.\s-]?\d{2}/i, weight: 12 },
    { pattern: /\b\d{2}[.\s-]\d{2}[.\s-]\d{3}[.\s-]\d{3}[.\s-]\d{3}[-.\s]\d{4}[.\s-]\d\b/, weight: 12 },
    { pattern: /LETAK\s+OBJEK\s+PAJAK|OBJEK\s+PAJAK/i, weight: 7 },
    { pattern: /NAMA\s+WAJIB\s+PAJAK|\bWAJIB\s+PAJAK\b/i, weight: 7 },
    { pattern: /TAHUN\s+PAJAK|\bNJOP\b|\bNJOPTKP\b/i, weight: 6 },
    { pattern: /YANG\s+HARUS\s+DIBAYAR|PBB\s+TERHUTANG/i, weight: 6 },
    { pattern: /NJOP\s+(?:BUMI|BANGUNAN)|TGL\.?\s*JATUH\s*TEMPO/i, weight: 6 },
    { pattern: /JATUH\s+TEMPO(?:\s+PEMBAYARAN)?/i, weight: 4 },
  ],
};

const LIFETIME_DOC_RULES: { label: string; pattern: RegExp; weight: number }[] = [
  { label: "KARTU TANDA PENDUDUK", pattern: /KARTU\s+TANDA\s+PENDUDUK/i, weight: 12 },
  { label: "SEUMUR HIDUP", pattern: /SEUMUR\s+H[I1]DUP/i, weight: 14 },
  { label: "NIK 16 DIGIT", pattern: /\bN[I1]K\b\s*[:.]?\s*[0-9OIlSBG]{16}/i, weight: 12 },
  { label: "PROVINSI KTP", pattern: /\bPROVINSI\b[\s\S]{0,60}(?:\bKABUPATEN\b|\bKOTA\b)/i, weight: 8 },
  { label: "LABEL NIK", pattern: /\bN[I1]K\b/i, weight: 7 },
  { label: "JENIS KELAMIN & AGAMA", pattern: /JENIS\s*KELAM[I1]N[\s\S]{0,220}\bAGAMA\b/i, weight: 8 },
  { label: "AGAMA KTP", pattern: /\b(?:ISLAM|KRISTEN|KATOLIK|HINDU|BUDDHA|KONGHUCU)\b/i, weight: 7 },
  { label: "STATUS PERKAWINAN", pattern: /STATUS\s+PERKAW[I1]NAN|BELUM\s+KAWIN|CERAI\s+HIDUP/i, weight: 6 },
  { label: "PEKERJAAN & WNI", pattern: /PEKERJAAN[\s\S]{0,160}KEWARGANEGARAAN/i, weight: 7 },
  { label: "GOLONGAN DARAH", pattern: /GOL(?:ONGAN)?\.?\s*DARAH/i, weight: 5 },
  { label: "KEWARGANEGARAAN WNI", pattern: /KEWARGANEGARAAN.*\bWNI\b|\bWNI\b/i, weight: 6 },
  { label: "KEL/DESA & RT/RW", pattern: /KEL(?:URAHAN)?\s*\/\s*DESA|RT\s*\/\s*RW/i, weight: 4 },
];

export const CONFIDENCE_THRESHOLD = 0.7;

// Parameter Persamaan (1) Bab II Proposal Revisi:
// Confidence = min(0.99; alpha + beta * TopScore + gamma * (TopScore - SecondScore))
const CONFIDENCE_ALPHA = 0.42;
const CONFIDENCE_BETA = 0.04;
const CONFIDENCE_GAMMA = 0.025;

/**
 * Mengidentifikasi dokumen kependudukan berlaku seumur hidup (seperti KTP-el)
 * sesuai Batasan Masalah #1 Proposal Revisi.
 */
export function detectLifetimeDocument(rawText: string): LifetimeDocumentDetection {
  const upper = rawText.toUpperCase();
  const matchedMarkers: string[] = [];
  let ktpScore = 0;

  for (const rule of LIFETIME_DOC_RULES) {
    if (rule.pattern.test(upper)) {
      ktpScore += rule.weight;
      matchedMarkers.push(rule.label);
    }
  }

  const docCls = classifyDocumentText(rawText);
  const topSupportedScore = docCls.scores[docCls.predicted_type];

  const hasExplicitSeumurHidup = matchedMarkers.includes("SEUMUR HIDUP");
  const isLifetime =
    (hasExplicitSeumurHidup && ktpScore >= 14 && topSupportedScore < ktpScore) ||
    (ktpScore >= 24 && topSupportedScore < ktpScore);

  if (isLifetime) {
    return {
      is_lifetime_document: true,
      detected_type: "KTP_SEUMUR_HIDUP",
      matched_markers: matchedMarkers,
      message:
        "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat masa berlaku rutin PindaiMasa (mendukung SIM, STNK, dan SPPT PBB). Foto sementara telah dihapus otomatis.",
    };
  }

  return {
    is_lifetime_document: false,
    detected_type: null,
    matched_markers: [],
    message: null,
  };
}

/**
 * Mengklasifikasikan jenis dokumen sasaran (SIM, STNK, SPPT PBB-P2)
 * berdasarkan fitur teks hasil OCR.
 */
export function classifyDocumentText(rawText: string): ClassificationResult {
  const scores: Record<DocumentType, number> = {
    SIM: 0,
    STNK: 0,
    PBB: 0,
  };

  const normalized = rawText.toUpperCase();

  (Object.keys(CLASSIFICATION_RULES) as DocumentType[]).forEach((type) => {
    for (const rule of CLASSIFICATION_RULES[type]) {
      if (rule.pattern.test(normalized)) {
        scores[type] += rule.weight;
      }
    }
  });

  const sorted = (Object.keys(scores) as DocumentType[]).sort(
    (a, b) => scores[b] - scores[a]
  );

  const bestType = sorted[0];
  const highestScore = scores[bestType];
  const runnerUpScore = scores[sorted[1]];

  let confidence = 0.0;
  if (highestScore > 0) {
    const margin = highestScore - runnerUpScore;
    const rawConf =
      CONFIDENCE_ALPHA +
      CONFIDENCE_BETA * highestScore +
      CONFIDENCE_GAMMA * margin;
    confidence = Math.min(0.99, Math.max(0.2, Math.round(rawConf * 100) / 100));
  }

  return {
    predicted_type: bestType,
    confidence_score: confidence,
    needs_manual_selection: confidence < CONFIDENCE_THRESHOLD,
    scores,
  };
}

const DATE_ROLE_RULES: Record<DateRoleClass, FeatureRule[]> = {
  PBB_ANNUAL_DUE: [
    { pattern: /JATUH\s*TEMPO|BATAS\s*(?:WAKTU\s*)?PEMBAYARAN/i, weight: 8 },
    { pattern: /\bSPPT\b|\bPBB(?:-P2)?\b|\bNOP\b|PAJAK\s+TERHUTANG/i, weight: 6 },
    { pattern: /YANG\s+HARUS\s+DIBAYAR|TAGIHAN\s+PAJAK/i, weight: 4 },
  ],
  STNK_PKB_ANNUAL: [
    { pattern: /JATUH\s*TEMPO\s*(?:PAJAK|PKB)|MASA\s*PAJAK|BERLAKU\s*PKB/i, weight: 9 },
    { pattern: /\bPKB\b|\bSWDKLLJ\b|\bSKPD\b|TANGGAL\s*PEMBAYARAN/i, weight: 7 },
    { pattern: /TAHUNAN|SAMSAT/i, weight: 3 },
  ],
  FIVE_YEAR_EXPIRY: [
    {
      pattern:
        /[8B]ERLAKU\s*(?:SAMPAI|HINGGA|S\s*\/\s*D)|DATE\s+[0O]F\s+EXP[I1]RE?|MASA\s*BERLAKU|VALID\s*UNTIL|\b[8B]ERLAKU\b[\s\S]{0,45}\bEXP[I1]RE?\b/i,
      weight: 10,
    },
    { pattern: /SURAT\s+IZIN\s+MENGEMUDI|STNK|DRIVING\s+LICEN[CS]E|VEHICLE\s+REGISTRATION|KODE\s+LOKASI/i, weight: 4 },
  ],
  NON_EXPIRY_DATE: [
    { pattern: /TEMPAT\s*\/?\s*T(?:GL|ANGGAL)\s*LAHIR|\bTGL\s*LAHIR|\bTTL\b/i, weight: 10 },
    { pattern: /DITETAPKAN|TANGGAL\s*(?:TERBIT|CETAK|PENGESAHAN)|TGL\.?\s*TERBIT|PKB\s+TERAKHIR|PETUGAS\s+PENETAPAN|KOREKTOR/i, weight: 10 },
    { pattern: /\b[A-Z]{3,20},\s+\d{1,2}\s+[A-Z]{3,9}\s+\d{4}\b/i, weight: 9 },
    { pattern: /^\s*2\s*[.)]\s*/i, weight: 7 },
  ],
};

const DATE_MONTH_MAP: Record<string, number> = {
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

function cleanDateDigits(s: string): string {
  return s
    .replace(/[Oo]/g, "0")
    .replace(/[Il|]/g, "1")
    .replace(/[Zz]/g, "2")
    .replace(/[Ss]/g, "5")
    .replace(/[Gg]/g, "6")
    .replace(/[Bb]/g, "8");
}

function parseCandidateIsoDate(token: string): string | null {
  const num = cleanDateDigits(token).match(/^(\d{1,2})[ \t]*[./-][ \t]*(\d{1,2})[ \t]*[./-][ \t]*(\d{4})$/);
  if (num) {
    const d = Number(num[1]);
    const m = Number(num[2]);
    const y = Number(num[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  const iso = cleanDateDigits(token).match(/^(\d{4})[ \t]*[./-][ \t]*(\d{1,2})[ \t]*[./-][ \t]*(\d{1,2})$/);
  if (iso) {
    const y = Number(iso[1]);
    const m = Number(iso[2]);
    const d = Number(iso[3]);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  const txt = token.match(
    /^(\d{1,2})\s+([A-Za-z]{3,9})(?:\s*[\/&]\s*[A-Za-z]{3,9})?\s+(\d{4})$/i
  );
  if (txt) {
    const d = Number(txt[1]);
    const m = DATE_MONTH_MAP[txt[2].toUpperCase()];
    const y = Number(txt[3]);
    if (m) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d) {
        return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      }
    }
  }

  return null;
}

/**
 * Mengklasifikasikan peran setiap kandidat tanggal pada teks hasil OCR
 * ke dalam 4 kelas target (PBB_ANNUAL_DUE, STNK_PKB_ANNUAL, FIVE_YEAR_EXPIRY, NON_EXPIRY_DATE)
 * menggunakan Persamaan (1) dengan ambang keputusan tau_c = 0.70.
 */
export function classifyDateRoles(
  rawText: string,
  docTypeHint?: DocumentType
): DateRoleClassificationResult {
  const lines = rawText
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const inferredDocType = docTypeHint ?? classifyDocumentText(rawText).predicted_type;
  const hasExplicitSimIdentity =
    /SURAT\s+IZIN\s+MENGEMUDI|DRIVING\s+LICEN[CS]E|\b\d{4}-\d{4}-\d{6}\b/i.test(rawText);
  const isSkpdSheet =
    inferredDocType === "STNK" &&
    /KETETAPAN\s+PAJAK\s+DAERAH|SWDKLLJ|NO\.?\s*SKUM|KOHIR|PKB\s+TERAKHIR|PEMBAHARUAN\s+STNK/i.test(
      rawText
    ) &&
    !/SURAT\s+TANDA\s+NOMOR\s+KENDARAAN|VEHICLE\s+REGISTRATION\s+CERTIFICATE|DATE\s+OF\s+EXPIRE/i.test(
      rawText
    );
  const candidates: DateRoleCandidate[] = [];

  const datePattern =
    /\b(?:\d{1,2}\s+[A-Za-z]{3,9}(?:\s*[\/&]\s*[A-Za-z]{3,9})?\s+\d{4}|[0-9OIlSBG]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBG]{1,2}[ \t]*[./-][ \t]*[0-9OIlSBG]{4}|\d{4}[ \t]*[./-][ \t]*\d{1,2}[ \t]*[./-][ \t]*\d{1,2})\b/gi;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const matches = line.match(datePattern);
    if (!matches) continue;

    // Gunakan konteks hingga 2 baris sebelumnya jika baris tsb tidak memuat tanggal sendiri
    // (mencegah label field sebelumnya bocor sekaligus menangkap header kolom tabel SKPD 'DITETAPKAN TANGGAL')
    const rawPrevLine = i > 0 ? lines[i - 1] : "";
    const prevHasOwnDate = rawPrevLine ? Boolean(rawPrevLine.match(datePattern)) : false;
    const rawPrev2Line = i > 1 && !prevHasOwnDate ? lines[i - 2] : "";
    const prev2HasOwnDate = rawPrev2Line ? Boolean(rawPrev2Line.match(datePattern)) : false;
    const prevLine = prevHasOwnDate ? "" : [prev2HasOwnDate ? "" : rawPrev2Line, rawPrevLine].filter(Boolean).join(" ");
    const contextSameLine = line.toUpperCase();
    const contextWithPrev = prevLine ? `${prevLine} ${line}`.toUpperCase() : contextSameLine;

    for (const token of matches) {
      const isoDate = parseCandidateIsoDate(token);
      if (!isoDate) continue;

      const scores: Record<DateRoleClass, number> = {
        PBB_ANNUAL_DUE: 0,
        STNK_PKB_ANNUAL: 0,
        FIVE_YEAR_EXPIRY: 0,
        NON_EXPIRY_DATE: 0,
      };

      (Object.keys(DATE_ROLE_RULES) as DateRoleClass[]).forEach((role) => {
        for (const rule of DATE_ROLE_RULES[role]) {
          if (rule.pattern.test(contextSameLine)) {
            scores[role] += rule.weight;
          } else if (rule.pattern.test(contextWithPrev)) {
            scores[role] += Math.round(rule.weight * 0.75);
          }
        }
      });

      // Bobot konteks dokumen secara global agar PBB vs STNK tidak rancu pada label 'JATUH TEMPO'
      if (inferredDocType === "PBB" && /JATUH\s*TEMPO/i.test(contextWithPrev)) {
        scores.PBB_ANNUAL_DUE += 5;
      } else if (inferredDocType === "STNK" && /JATUH\s*TEMPO/i.test(contextWithPrev)) {
        scores.STNK_PKB_ANNUAL += 5;
      } else if (isSkpdSheet && /BERLAKU\s*SAMPAI/i.test(contextWithPrev)) {
        scores.STNK_PKB_ANNUAL += 12;
      } else if (
        inferredDocType === "STNK" &&
        !isSkpdSheet &&
        scores.NON_EXPIRY_DATE === 0 &&
        !/PKB\s+TERAKHIR|DITETAPKAN/i.test(contextWithPrev) &&
        (/\b[8B]ERLAKU\b|\bEXP[I1]RE?\b/i.test(contextWithPrev) ||
          isoDate >= `${new Date().getUTCFullYear() + 1}-01-01`)
      ) {
        scores.FIVE_YEAR_EXPIRY = Math.max(scores.FIVE_YEAR_EXPIRY, 7);
      } else if (inferredDocType === "SIM" && scores.FIVE_YEAR_EXPIRY > 0) {
        scores.FIVE_YEAR_EXPIRY += 3;
      } else if (
        inferredDocType === "SIM" &&
        hasExplicitSimIdentity &&
        scores.NON_EXPIRY_DATE === 0 &&
        scores.PBB_ANNUAL_DUE === 0 &&
        scores.STNK_PKB_ANNUAL === 0 &&
        scores.FIVE_YEAR_EXPIRY === 0
      ) {
        // SIM modern (2019+/2024+) mencetak tanggal masa berlaku di bagian bawah tanpa teks "Berlaku s/d"
        const looksLikeBirthOrCityLine =
          /^\s*2\s*[.)]|\bLAHIR\b/i.test(contextWithPrev) ||
          /^[A-Za-z\s]{3,20},\s*\d/.test(line.trim());
        const isLowerStandaloneDate =
          i >= Math.floor(lines.length * 0.5) && line.trim().split(/\s+/).length <= 3;
        const earlierBirth = candidates.some(
          (c) => c.predicted_role === "NON_EXPIRY_DATE" && c.iso_date < isoDate
        );
        if (!looksLikeBirthOrCityLine && (isLowerStandaloneDate || earlierBirth)) {
          scores.FIVE_YEAR_EXPIRY += earlierBirth ? 8 : 6;
        }
      }

      const fallbackDefaultRole: DateRoleClass =
        inferredDocType === "PBB" ? "PBB_ANNUAL_DUE" : "FIVE_YEAR_EXPIRY";
      const sortedRoles = (Object.keys(scores) as DateRoleClass[]).sort(
        (a, b) => scores[b] - scores[a]
      );
      const topScore = scores[sortedRoles[0]];
      const topRole = topScore === 0 ? fallbackDefaultRole : sortedRoles[0];
      const secondScore = scores[sortedRoles[1]];

      let confidence = 0.0;
      if (topScore > 0) {
        const rawConf =
          CONFIDENCE_ALPHA +
          CONFIDENCE_BETA * topScore +
          CONFIDENCE_GAMMA * (topScore - secondScore);
        confidence = Math.min(0.99, Math.max(0.2, Math.round(rawConf * 100) / 100));
      }

      candidates.push({
        raw_token: token,
        iso_date: isoDate,
        line_index: i,
        context_line: line,
        predicted_role: topRole,
        confidence,
        needs_manual_selection: confidence < CONFIDENCE_THRESHOLD,
        scores,
      });
    }
  }

  const bestByRole: Partial<Record<DateRoleClass, DateRoleCandidate>> = {};
  for (const cand of candidates) {
    const existing = bestByRole[cand.predicted_role];
    if (!existing || cand.confidence > existing.confidence) {
      bestByRole[cand.predicted_role] = cand;
    }
  }

  const expiryCandidates = candidates.filter(
    (c) => c.predicted_role !== "NON_EXPIRY_DATE"
  );
  const overallConfidence =
    expiryCandidates.length > 0
      ? Math.max(...expiryCandidates.map((c) => c.confidence))
      : 0.0;

  return {
    overall_confidence: overallConfidence,
    needs_manual_selection: overallConfidence < CONFIDENCE_THRESHOLD,
    threshold: CONFIDENCE_THRESHOLD,
    candidates,
    best_by_role: bestByRole,
  };
}
