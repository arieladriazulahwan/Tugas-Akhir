import type {
  DocumentRecord,
  DocumentStatus,
  ExtractionMode,
  OcrScanPayload,
  ReminderRecord,
  ReminderType,
} from "@/types/document";

export function getDocumentStatus(document: DocumentRecord): DocumentStatus {
  const dates = [
    document.expiresAt,
    document.annualTaxDue,
    document.fiveYearDue,
  ].filter(Boolean) as string[];

  if (dates.length === 0) return "Aktif";

  const nearest = Math.min(...dates.map((date) => daysUntil(date)));
  if (nearest < 0) return "Kedaluwarsa";
  if (nearest <= 30) return "Segera Jatuh Tempo";
  return "Aktif";
}

export function daysUntil(dateString: string): number {
  const clean = dateString.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;

  const [year, month, day] = parts;
  const target = new Date(year, month - 1, day);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86_400_000);
}

export function formatDate(dateString?: string | null): string {
  if (!dateString) return "Tidak tersedia";
  const clean = dateString.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return clean;

  const [year, month, day] = parts;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return (
    parsed.getFullYear() === year &&
    parsed.getMonth() === month - 1 &&
    parsed.getDate() === day
  );
}

function addDaysToIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return [
    dt.getFullYear(),
    String(dt.getMonth() + 1).padStart(2, "0"),
    String(dt.getDate()).padStart(2, "0"),
  ].join("-");
}

export function getReminderLabel(type: ReminderType, offsetDays?: number): string {
  if (type === "ANNUAL_DUE") {
    if (offsetDays === 0) return "Pajak Tahunan PKB (Hari-H)";
    if (offsetDays !== undefined && offsetDays < 0)
      return `PKB Tahunan Terlambat (H+${Math.abs(offsetDays)})`;
    if (offsetDays !== undefined && offsetDays > 0)
      return `Pajak Tahunan PKB (H-${offsetDays})`;
    return "Pajak Tahunan (PKB STNK)";
  }
  if (type === "ON_EXPIRY") return "Hari Jatuh Tempo (H-0)";
  if (type === "AFTER_EXPIRY") {
    if (offsetDays !== undefined && offsetDays < 0)
      return `Pasca-Kedaluwarsa (H+${Math.abs(offsetDays)})`;
    return "Pasca-Kedaluwarsa (H+)";
  }
  if (offsetDays !== undefined && offsetDays > 0) {
    return offsetDays <= 7
      ? `Countdown Harian (H-${offsetDays})`
      : `Pra-Kedaluwarsa (H-${offsetDays})`;
  }
  return "Pra-Kedaluwarsa";
}

/**
 * Menghasilkan daftar jadwal pengingat siklus penuh sesuai aturan backend
 * (untuk Mode Offline/Demo saat backend tidak terhubung):
 * - SIM: H-30, H-14, harian H-7 s/d H-1, H-0, serta H+1..H+7 & mingguan (tahun terakhir <= 1 tahun)
 * - STNK: Siklus ganda (PKB ANNUAL_DUE 1 thn + Plat 5 tahun EXPIRY)
 * - PBB (SPPT PBB-P2): Siklus jatuh tempo tahunan (1 thn)
 */
export function generateLocalFullReminders(
  documents: DocumentRecord[]
): ReminderRecord[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayIso = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  const result: ReminderRecord[] = [];
  const beforeOffsets = [30, 14, 7, 6, 5, 4, 3, 2, 1, 0];

  for (const doc of documents) {
    const pushSchedule = (
      targetIso: string,
      daysBefore: number,
      remType: ReminderType
    ) => {
      const remDate = addDaysToIso(targetIso, -daysBefore);
      if (remDate < todayIso) return;
      result.push({
        id: `${doc.id}-${remType}-${daysBefore}`,
        documentId: doc.id,
        category: doc.category,
        documentTitle: doc.title,
        kind: getReminderLabel(remType, daysBefore),
        reminderType: remType,
        dueDate: targetIso,
        reminderDate: remDate,
        status: "PENDING",
      });
    };

    if (doc.category === "STNK" && doc.annualTaxDue) {
      for (const offset of beforeOffsets) {
        pushSchedule(doc.annualTaxDue, offset, "ANNUAL_DUE");
      }
      for (let afterDay = 1; afterDay <= 7; afterDay++) {
        pushSchedule(doc.annualTaxDue, -afterDay, "ANNUAL_DUE");
      }
    }

    const mainExpiry =
      doc.category === "STNK" ? doc.fiveYearDue : doc.expiresAt;
    if (mainExpiry) {
      for (const offset of beforeOffsets) {
        pushSchedule(
          mainExpiry,
          offset,
          offset === 0 ? "ON_EXPIRY" : "BEFORE_EXPIRY"
        );
      }

      for (let afterDay = 1; afterDay <= 7; afterDay++) {
        pushSchedule(mainExpiry, -afterDay, "AFTER_EXPIRY");
      }
      for (const week of [2, 3, 4]) {
        pushSchedule(mainExpiry, -(week * 7), "AFTER_EXPIRY");
      }
    }
  }

  return result.sort((a, b) => a.reminderDate.localeCompare(b.reminderDate));
}

export function getReminders(documents: DocumentRecord[]): ReminderRecord[] {
  return generateLocalFullReminders(documents);
}

export function levenshteinSimilarityClient(a: string, b: string): number {
  const s = a.toUpperCase().trim();
  const t = b.toUpperCase().trim();
  const m = s.length;
  const n = t.length;
  const maxLen = Math.max(m, n);
  if (maxLen === 0) return 1;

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

  return Math.round((1 - dp[m][n] / maxLen) * 1000) / 1000;
}

export type OfflineSampleKey =
  | "SIM_CLEAN"
  | "SIM_NOISY"
  | "STNK_CLEAN"
  | "STNK_NOISY"
  | "PBB_CLEAN"
  | "PBB_NOISY"
  | "KTP_LIFETIME";

/**
 * Simulasi ekstraksi lokal untuk uji cepat pada Mode Demo Offline (saat Backend tidak aktif).
 */
export function buildOfflineSampleOcrResult(
  sampleKey: OfflineSampleKey,
  mode: ExtractionMode
): OcrScanPayload {
  const isNoisy = sampleKey.endsWith("_NOISY");
  const isHybrid = mode === "HYBRID";

  if (sampleKey === "KTP_LIFETIME") {
    return {
      originalName: "sampel-ktp-seumur-hidup.jpg",
      out_of_scope: true,
      rejected_reason: "LIFETIME_DOCUMENT",
      detected_lifetime_type: "KTP_SEUMUR_HIDUP",
      matched_markers: ["SEUMUR HIDUP", "NIK 16 DIGIT", "KARTU TANDA PENDUDUK"],
      rejection_message:
        "Dokumen KTP-el berlaku seumur hidup dan berada di luar cakupan pengingat masa berlaku rutin PindaiMasa (mendukung SIM, STNK, dan SPPT PBB). Foto sementara telah dihapus otomatis.",
      classification: null,
      date_role_classification: null,
      effective_type: null,
      extraction_mode: mode,
      extractedText:
        "PROVINSI SULAWESI TENGAH\nKOTA PALU\nNIK : 7271********0001\nBerlaku Hingga : SEUMUR HIDUP",
      extractedData: null,
    };
  }

  const todayIso = [
    new Date().getFullYear(),
    String(new Date().getMonth() + 1).padStart(2, "0"),
    String(new Date().getDate()).padStart(2, "0"),
  ].join("-");

  if (sampleKey.startsWith("PBB")) {
    const pbbDue = addDaysToIso(todayIso, 25);
    const rawText = isNoisy
      ? `SPPT PAJAK BUMI DAN BANGUNAN TAHUN 2O26\nN0P : 72.71.O1O.OO1.OO1-O123.O\nN4MA WAJIB PAJAK : BUDI SANTOSO\nDITETAPK4N TANGGAL : 10-O2-2026\nTUH TEMP0 PEMBAYARAN : ${pbbDue}`
      : `SURAT PEMBERITAHUAN PAJAK TERHUTANG\nPAJAK BUMI DAN BANGUNAN TAHUN PAJAK 2026\nNOP : 72.71.010.001.001-0123.0\nNAMA WAJIB PAJAK : BUDI SANTOSO\nLETAK OBJEK PAJAK : JL. MOH. YAMIN NO. 15 PALU\nPBB YANG HARUS DIBAYAR : Rp 245.000\nDITETAPKAN TANGGAL : 10-02-2026\nTANGGAL JATUH TEMPO : ${pbbDue}`;

    if (isNoisy && !isHybrid) {
      return {
        originalName: "sampel-pbb-berderau.jpg",
        classification: {
          predicted_type: "PBB",
          confidence_score: 0.76,
          needs_manual_selection: false,
        },
        date_role_classification: {
          overall_confidence: 0.62,
          needs_manual_selection: true,
          threshold: 0.7,
          candidates: [],
        },
        effective_type: "PBB",
        extraction_mode: mode,
        extractedText: rawText,
        extractedData: {
          documentType: "PBB",
          nop: "",
          taxYear: "",
          taxpayerName: "",
          issueDate: "",
          expiryDate: "",
          warnings: [
            "Mode Baseline gagal mengenali label terpotong 'TUH TEMP0' dan angka NOP berderau '72.71.O1O...' tanpa Dual-Metric HIE.",
          ],
        },
      };
    }

    const simNop = levenshteinSimilarityClient("TUH TEMP0", "JATUH TEMPO");
    return {
      originalName: isNoisy ? "sampel-pbb-berderau.jpg" : "sampel-pbb-bersih.jpg",
      classification: {
        predicted_type: "PBB",
        confidence_score: isNoisy ? 0.89 : 0.99,
        needs_manual_selection: false,
      },
      date_role_classification: {
        overall_confidence: isNoisy ? 0.86 : 0.96,
        needs_manual_selection: false,
        threshold: 0.7,
        candidates: [
          {
            raw_token: "10-02-2026",
            iso_date: "2026-02-10",
            line_index: 4,
            context_line: "DITETAPKAN TANGGAL : 10-02-2026",
            predicted_role: "NON_EXPIRY_DATE",
            confidence: 0.91,
            needs_manual_selection: false,
          },
          {
            raw_token: pbbDue,
            iso_date: pbbDue,
            line_index: 5,
            context_line: `TANGGAL JATUH TEMPO : ${pbbDue}`,
            predicted_role: "PBB_ANNUAL_DUE",
            confidence: isNoisy ? 0.86 : 0.96,
            needs_manual_selection: false,
          },
        ],
      },
      effective_type: "PBB",
      extraction_mode: mode,
      extractedText: rawText,
      extractedData: {
        documentType: "PBB",
        nop: "72.71.010.001.001-0123.0",
        taxYear: "2026",
        taxpayerName: "BUDI SANTOSO",
        objectAddress: "JL. MOH. YAMIN NO. 15 PALU",
        taxAmount: "Rp 245.000",
        issueDate: "2026-02-10",
        expiryDate: pbbDue,
        warnings: isNoisy
          ? [
              `Dual-Metric Recovery: potongan label 'TUH TEMP0' selaras 'JATUH TEMPO' (Sim: ${simNop}) & pemilah peran memisahkan tanggal penetapan 10-02-2026.`,
            ]
          : [],
      },
    };
  }

  if (sampleKey.startsWith("SIM")) {
    const rawText = isNoisy
      ? `SURAT IZIN MENGEMUDI C\n3242-77O7-OOOO31\nN4MA : SANDRA ZULVIKAR SYAM\nTEMPAT/T6L LAHIR : PALU, O1-O7-1977\n8ERLAKU HING6A : 16-O6-2O28`
      : `KEPOLISIAN NEGARA REPUBLIK INDONESIA\nSURAT IZIN MENGEMUDI C\n3242-7707-000031\n1. SANDRA ZULVIKAR SYAM\n2. PALU, 01-07-1977\n4. JL SAM RATULANGI NO 42 PALU\nBerlaku s/d 16-06-2028`;

    if (isNoisy && !isHybrid) {
      return {
        originalName: "sampel-sim-berderau.jpg",
        classification: {
          predicted_type: "SIM",
          confidence_score: 0.74,
          needs_manual_selection: false,
        },
        date_role_classification: {
          overall_confidence: 0.61,
          needs_manual_selection: true,
          threshold: 0.7,
          candidates: [],
        },
        effective_type: "SIM",
        extraction_mode: mode,
        extractedText: rawText,
        extractedData: {
          documentType: "SIM",
          licenseClass: "C",
          licenseNumber: "",
          fullName: "",
          expiryDate: "",
          warnings: [
            "Mode Baseline gagal mencocokkan frasa berderau '8ERLAKU HING6A' dan nomor '3242-77O7-OOOO31'.",
          ],
        },
      };
    }

    const simExp = levenshteinSimilarityClient("8ERLAKU HING6A", "BERLAKU HINGGA");
    return {
      originalName: isNoisy ? "sampel-sim-berderau.jpg" : "sampel-sim-bersih.jpg",
      classification: {
        predicted_type: "SIM",
        confidence_score: isNoisy ? 0.88 : 0.99,
        needs_manual_selection: false,
      },
      date_role_classification: {
        overall_confidence: isNoisy ? 0.85 : 0.96,
        needs_manual_selection: false,
        threshold: 0.7,
        candidates: [
          {
            raw_token: "01-07-1977",
            iso_date: "1977-07-01",
            line_index: 4,
            context_line: "2. PALU, 01-07-1977",
            predicted_role: "NON_EXPIRY_DATE",
            confidence: 0.92,
            needs_manual_selection: false,
          },
          {
            raw_token: "16-06-2028",
            iso_date: "2028-06-16",
            line_index: 6,
            context_line: "Berlaku s/d 16-06-2028",
            predicted_role: "FIVE_YEAR_EXPIRY",
            confidence: isNoisy ? 0.85 : 0.96,
            needs_manual_selection: false,
          },
        ],
      },
      effective_type: "SIM",
      extraction_mode: mode,
      extractedText: rawText,
      extractedData: {
        documentType: "SIM",
        licenseClass: "C",
        licenseNumber: "3242-7707-000031",
        fullName: "SANDRA ZULVIKAR SYAM",
        placeOfBirth: "PALU",
        dateOfBirth: "1977-07-01",
        address: "JL. SAM RATULANGI NO. 42, PALU",
        expiryDate: "2028-06-16",
        warnings: isNoisy
          ? [
              `Dual-Metric Recovery: '8ERLAKU HING6A' -> 'BERLAKU HINGGA' (Sim: ${simExp} >= 0.75).`,
            ]
          : [],
      },
    };
  }

  // STNK
  const annualDue = addDaysToIso(todayIso, 20);
  const rawText = isNoisy
    ? `SURAT TANDA NOMOR KENDARAAN BERMOTOR\nN0M0R REGISTRAS1 : DN 4589 XY\nNAMA PEM1L1K : SANDRA ZULVIKAR SYAM\nJATUH TEMP0 PAJAK : ${annualDue}\nM4SA 8ERL4KU : 20-O8-2O29`
    : `SURAT TANDA NOMOR KENDARAAN BERMOTOR\nNOMOR REGISTRASI : DN 4589 XY\nNAMA PEMILIK : SANDRA ZULVIKAR SYAM\nMERK / TYPE : HONDA / VARIO 160 CBS\nJATUH TEMPO PAJAK : ${annualDue}\nBERLAKU SAMPAI : 20-08-2029`;

  if (isNoisy && !isHybrid) {
    return {
      originalName: "sampel-stnk-berderau.jpg",
      classification: {
        predicted_type: "STNK",
        confidence_score: 0.79,
        needs_manual_selection: false,
      },
      date_role_classification: {
        overall_confidence: 0.64,
        needs_manual_selection: true,
        threshold: 0.7,
        candidates: [],
      },
      effective_type: "STNK",
      extraction_mode: mode,
      extractedText: rawText,
      extractedData: {
        documentType: "STNK",
        plateNumber: "",
        ownerName: "",
        annualDueDate: "",
        expiryDate: "",
        warnings: [
          "Mode Baseline gagal mencocokkan label 'N0M0R REGISTRAS1', 'NAMA PEM1L1K', dan 'M4SA 8ERL4KU'.",
        ],
      },
    };
  }

  const simReg = levenshteinSimilarityClient("N0M0R REGISTRAS1", "NOMOR REGISTRASI");
  return {
    originalName: isNoisy ? "sampel-stnk-berderau.jpg" : "sampel-stnk-bersih.jpg",
    classification: {
      predicted_type: "STNK",
      confidence_score: isNoisy ? 0.87 : 0.99,
      needs_manual_selection: false,
    },
    date_role_classification: {
      overall_confidence: isNoisy ? 0.86 : 0.97,
      needs_manual_selection: false,
      threshold: 0.7,
      candidates: [
        {
          raw_token: annualDue,
          iso_date: annualDue,
          line_index: 4,
          context_line: `JATUH TEMPO PAJAK : ${annualDue}`,
          predicted_role: "STNK_PKB_ANNUAL",
          confidence: 0.94,
          needs_manual_selection: false,
        },
        {
          raw_token: "20-08-2029",
          iso_date: "2029-08-20",
          line_index: 5,
          context_line: "BERLAKU SAMPAI : 20-08-2029",
          predicted_role: "FIVE_YEAR_EXPIRY",
          confidence: isNoisy ? 0.86 : 0.97,
          needs_manual_selection: false,
        },
      ],
    },
    effective_type: "STNK",
    extraction_mode: mode,
    extractedText: rawText,
    extractedData: {
      documentType: "STNK",
      plateNumber: "DN 4589 XY",
      ownerName: "SANDRA ZULVIKAR SYAM",
      brandType: "HONDA / VARIO 160 CBS",
      frameNumber: "MH1KF0112RK123456",
      engineNumber: "KF01E1123456",
      annualDueDate: annualDue,
      expiryDate: "2029-08-20",
      warnings: isNoisy
        ? [
            `Dual-Metric Recovery: 'N0M0R REGISTRAS1' -> 'NOMOR REGISTRASI' (Sim: ${simReg} >= 0.75).`,
          ]
        : [],
    },
  };
}
