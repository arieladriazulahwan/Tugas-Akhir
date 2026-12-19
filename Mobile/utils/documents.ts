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
 * - KTP-el: 0 pengingat (Seumur Hidup)
 * - SIM: H-30, H-14, harian H-7 s/d H-1, H-0, serta H+1..H+7 & mingguan hingga 52 minggu
 * - STNK: Siklus ganda (PKB ANNUAL_DUE + Plat 5 tahun EXPIRY)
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
    if (doc.category === "KTP") continue;

    const pushSchedule = (
      targetIso: string,
      daysBefore: number,
      remType: ReminderType
    ) => {
      const remDate = addDaysToIso(targetIso, -daysBefore);
      if (remDate < todayIso) return; // Backend only keeps today/future PENDING schedules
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

    // STNK Pajak Tahunan (PKB)
    if (doc.category === "STNK" && doc.annualTaxDue) {
      for (const offset of beforeOffsets) {
        pushSchedule(doc.annualTaxDue, offset, "ANNUAL_DUE");
      }
    }

    // SIM atau STNK 5 Tahunan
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

      // Pasca-kedaluwarsa harian H+1 s.d. H+7 (jika masih berlaku mendatang / baru saja lewat)
      for (let afterDay = 1; afterDay <= 7; afterDay++) {
        pushSchedule(mainExpiry, -afterDay, "AFTER_EXPIRY");
      }
      // Sampel mingguan H+14..H+28 agar ringkas di daftar lokal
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

/**
 * Simulasi ekstraksi lokal untuk uji cepat pada Mode Demo Offline (saat Backend tidak aktif).
 */
export function buildOfflineSampleOcrResult(
  sampleKey:
    | "KTP_CLEAN"
    | "KTP_NOISY"
    | "SIM_CLEAN"
    | "SIM_NOISY"
    | "STNK_CLEAN"
    | "STNK_NOISY",
  mode: ExtractionMode
): OcrScanPayload {
  const isNoisy = sampleKey.endsWith("_NOISY");
  const isHybrid = mode === "HYBRID";

  if (sampleKey.startsWith("KTP")) {
    const rawText = isNoisy
      ? `PROVINSI SULAWESI TENGGARA\nKOTA KENDARI\nN1K : 7471O1O1O777OOO1\nN4MA : SANDRA ZULVIKAR SYAM\nTEMPAT/T6L LAHIR : KENDARI, O1-O7-1977\nAL4MAT : JL. LAUTE NO. 92\nSEUMUR HIDUP`
      : `PROVINSI SULAWESI TENGGARA\nKOTA KENDARI\nNIK : 7471010107770001\nNama : SANDRA ZULVIKAR SYAM\nTempat/Tgl Lahir : KENDARI, 01-07-1977\nAlamat : JL. LAUTE NO. 92\nBerlaku Hingga : SEUMUR HIDUP`;

    if (isNoisy && !isHybrid) {
      return {
        originalName: "sampel-ktp-berderau.jpg",
        classification: {
          predicted_type: "KTP",
          confidence_score: 0.78,
          needs_manual_selection: false,
        },
        effective_type: "KTP",
        extraction_mode: mode,
        extractedText: rawText,
        extractedData: {
          documentType: "KTP",
          nik: "",
          fullName: "",
          placeOfBirth: "KENDARI",
          dateOfBirth: "",
          address: "",
          expiryDate: null,
          warnings: [
            "Mode Baseline gagal mengenali label berderau 'N1K', 'N4MA', dan 'AL4MAT' tanpa Levenshtein Distance.",
          ],
        },
      };
    }

    const simNik = levenshteinSimilarityClient("N1K", "NIK");
    const simNama = levenshteinSimilarityClient("N4MA", "NAMA");
    return {
      originalName: isNoisy ? "sampel-ktp-berderau.jpg" : "sampel-ktp-bersih.jpg",
      classification: {
        predicted_type: "KTP",
        confidence_score: isNoisy ? 0.86 : 0.99,
        needs_manual_selection: false,
      },
      effective_type: "KTP",
      extraction_mode: mode,
      extractedText: rawText,
      extractedData: {
        documentType: "KTP",
        nik: "7471010107770001",
        fullName: "SANDRA ZULVIKAR SYAM",
        placeOfBirth: "KENDARI",
        dateOfBirth: "1977-07-01",
        address: "JL. LAUTE NO. 92, MANDONGA, KENDARI",
        expiryDate: null,
        warnings: isNoisy
          ? [
              `Levenshtein Recovery: 'N1K' -> 'NIK' (Sim: ${simNik}), 'N4MA' -> 'NAMA' (Sim: ${simNama}).`,
              "KTP-el berlaku Seumur Hidup (UU No. 24/2013).",
            ]
          : ["KTP-el berlaku Seumur Hidup (UU No. 24/2013)."],
      },
    };
  }

  if (sampleKey.startsWith("SIM")) {
    const rawText = isNoisy
      ? `SURAT IZIN MENGEMUDI C\n3242-77O7-OOOO31\nN4MA : SANDRA ZULVIKAR SYAM\nTEMPAT/T6L LAHIR : KENDARI, O1-O7-1977\n8ERLAKU HING6A : 16-O6-2O28`
      : `KEPOLISIAN NEGARA REPUBLIK INDONESIA\nSURAT IZIN MENGEMUDI C\n3242-7707-000031\n1. SANDRA ZULVIKAR SYAM\n2. KENDARI, 01-07-1977\n4. JL LAUTE NO 92 KENDARI\nBerlaku s/d 16-06-2028`;

    if (isNoisy && !isHybrid) {
      return {
        originalName: "sampel-sim-berderau.jpg",
        classification: {
          predicted_type: "SIM",
          confidence_score: 0.74,
          needs_manual_selection: false,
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
      effective_type: "SIM",
      extraction_mode: mode,
      extractedText: rawText,
      extractedData: {
        documentType: "SIM",
        licenseClass: "C",
        licenseNumber: "3242-7707-000031",
        fullName: "SANDRA ZULVIKAR SYAM",
        placeOfBirth: "KENDARI",
        dateOfBirth: "1977-07-01",
        address: "JL. LAUTE NO. 92, KENDARI",
        expiryDate: "2028-06-16",
        warnings: isNoisy
          ? [
              `Levenshtein Recovery: '8ERLAKU HING6A' -> 'BERLAKU HINGGA' (Sim: ${simExp} >= 0.75).`,
            ]
          : [],
      },
    };
  }

  // STNK
  const annualDue = addDaysToIso(
    [
      new Date().getFullYear(),
      String(new Date().getMonth() + 1).padStart(2, "0"),
      String(new Date().getDate()).padStart(2, "0"),
    ].join("-"),
    20
  );
  const rawText = isNoisy
    ? `SURAT TANDA NOMOR KENDARAAN BERMOTOR\nN0M0R REGISTRAS1 : DT 4589 XY\nNAMA PEM1L1K : SANDRA ZULVIKAR SYAM\nJATUH TEMP0 PAJAK : ${annualDue}\nM4SA 8ERL4KU : 20-O8-2O29`
    : `SURAT TANDA NOMOR KENDARAAN BERMOTOR\nNOMOR REGISTRASI : DT 4589 XY\nNAMA PEMILIK : SANDRA ZULVIKAR SYAM\nMERK / TYPE : HONDA / VARIO 160 CBS\nJATUH TEMPO PAJAK : ${annualDue}\nBERLAKU SAMPAI : 20-08-2029`;

  if (isNoisy && !isHybrid) {
    return {
      originalName: "sampel-stnk-berderau.jpg",
      classification: {
        predicted_type: "STNK",
        confidence_score: 0.79,
        needs_manual_selection: false,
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
    effective_type: "STNK",
    extraction_mode: mode,
    extractedText: rawText,
    extractedData: {
      documentType: "STNK",
      plateNumber: "DT 4589 XY",
      ownerName: "SANDRA ZULVIKAR SYAM",
      brandType: "HONDA / VARIO 160 CBS",
      frameNumber: "MH1KF0112RK123456",
      engineNumber: "KF01E1123456",
      annualDueDate: annualDue,
      expiryDate: "2029-08-20",
      warnings: isNoisy
        ? [
            `Levenshtein Recovery: 'N0M0R REGISTRAS1' -> 'NOMOR REGISTRASI' (Sim: ${simReg} >= 0.75).`,
          ]
        : [],
    },
  };
}
