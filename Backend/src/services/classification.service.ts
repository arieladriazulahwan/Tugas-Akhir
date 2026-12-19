export type DocumentType = "KTP" | "SIM" | "STNK";

export interface ClassificationResult {
  predicted_type: DocumentType;
  confidence_score: number;
  needs_manual_selection: boolean;
  scores: Record<DocumentType, number>;
}

interface FeatureRule {
  pattern: RegExp;
  weight: number;
}

const CLASSIFICATION_RULES: Record<DocumentType, FeatureRule[]> = {
  KTP: [
    { pattern: /KARTU\s+TANDA\s+PENDUDUK/i, weight: 12 },
    { pattern: /\bNIK\b\s*[:.]?\s*\d{16}/i, weight: 12 },
    { pattern: /\b\d{16}\b/, weight: 6 },
    { pattern: /PROVINSI\s+[A-Z\s]+/i, weight: 6 },
    { pattern: /(?:KABUPATEN|KOTA)\s+[A-Z\s]+/i, weight: 5 },
    { pattern: /STATUS\s+PERKAWINAN/i, weight: 6 },
    { pattern: /GOL(?:ONGAN)?\.?\s*DARAH/i, weight: 5 },
    { pattern: /KEWARGANEGARAAN/i, weight: 5 },
    { pattern: /\bWNI\b/i, weight: 4 },
    { pattern: /SEUMUR\s+HIDUP/i, weight: 8 },
    { pattern: /AGAMA\s*[:.]/i, weight: 4 },
    { pattern: /RT\s*\/\s*RW/i, weight: 4 },
    { pattern: /KEL(?:URAHAN)?\s*\/\s*DESA/i, weight: 4 },
    { pattern: /KECAMATAN/i, weight: 4 },
  ],
  SIM: [
    { pattern: /SURAT\s+IZIN\s+MENGEMUDI/i, weight: 12 },
    { pattern: /DRIVING\s+LICEN[CS]E/i, weight: 10 },
    { pattern: /\b\d{4}-\d{4}-\d{6}\b/, weight: 12 },
    { pattern: /(?:SURAT\s+IZIN\s+MENGEMUDI|SIM)\s*([A-D](?:\s*I{1,2})?)/i, weight: 8 },
    { pattern: /KEPOLISIAN\s+NEGARA\s+REPUBLIK\s+INDONESIA/i, weight: 4 },
    { pattern: /KORLANTAS|POLRI/i, weight: 4 },
    { pattern: /\bPRIA\b|\bWANITA\b/i, weight: 3 },
  ],
  STNK: [
    { pattern: /SURAT\s+TANDA\s+NOMOR\s+KENDARAAN/i, weight: 14 },
    { pattern: /\bSTNK\b/i, weight: 10 },
    { pattern: /NOMOR\s+REGISTRASI|NO\.?\s*POLISI/i, weight: 8 },
    { pattern: /NOMOR\s+RANGKA|NO\.?\s*RANGKA|\bVIN\b/i, weight: 8 },
    { pattern: /NOMOR\s+MESIN|NO\.?\s*MESIN/i, weight: 8 },
    { pattern: /MERK\s*[\/&]\s*T(?:IPE|YPE)/i, weight: 7 },
    { pattern: /\bPKB\b|\bSWDKLLJ\b|\bBBN[- ]?KB\b/i, weight: 8 },
    { pattern: /SAMSAT/i, weight: 6 },
    { pattern: /ISI\s+SILINDER|DAYA\s+LISTRIK/i, weight: 6 },
    { pattern: /TAHUN\s+PEMBUATAN/i, weight: 6 },
    { pattern: /\b[A-Z]{1,2}\s+\d{1,4}\s+[A-Z]{1,3}\b/, weight: 4 },
  ],
};

const CONFIDENCE_THRESHOLD = 0.7;

/**
 * Mengklasifikasikan jenis dokumen resmi Indonesia (KTP-el, SIM, STNK)
 * dari teks hasil OCR menggunakan pembobotan fitur kata kunci dan struktur pola dokumen.
 * Sesuai Persamaan (2.1a) dan (2.1b) pada Bab II Proposal Tugas Akhir.
 */
export function classifyDocumentText(rawText: string): ClassificationResult {
  const scores: Record<DocumentType, number> = {
    KTP: 0,
    SIM: 0,
    STNK: 0,
  };

  const normalized = rawText.toUpperCase();

  // Hitung skor per kategori dokumen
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

  // Hitung confidence score terkalibrasi antara 0.00 - 0.99
  let confidence = 0.0;

  if (highestScore > 0) {
    const margin = highestScore - runnerUpScore;
    // Semakin tinggi skor dan selisihnya terhadap peringkat kedua, semakin tinggi keyakinan
    const rawConfidence = (highestScore + margin * 0.5) / (highestScore + 10);
    confidence = Math.min(0.99, Math.max(0.2, Math.round(rawConfidence * 100) / 100));
  }

  const needsManual = confidence < CONFIDENCE_THRESHOLD;

  return {
    predicted_type: bestType,
    confidence_score: confidence,
    needs_manual_selection: needsManual,
    scores,
  };
}
