import {
  classifyDateRoles,
  classifyDocumentText,
  DateRoleClass,
  DocumentType,
} from "./services/classification.service";
import {
  extractDocumentInformation,
  ExtractionMode,
} from "./services/information-extraction.service";

type ImageCondition = "BAIK" | "BURAM" | "GELAP" | "MIRING";

interface BenchmarkCase {
  id: string;
  label: DocumentType;
  condition: ImageCondition;
  description: string;
  rawText: string;
  expected: Record<string, string | null>;
  expectedDateRoles?: Array<{ iso_date: string; role: DateRoleClass }>;
}

const BENCHMARK_CASES: BenchmarkCase[] = [
  // ==================== 10 KASUS SIM ====================
  {
    id: "SIM-01",
    label: "SIM",
    condition: "BAIK",
    description: "SIM C standar bersih lengkap",
    rawText: `KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI C
3242-7707-000031
1. ANDI SANTOSO
2. PALU, 01-01-1985
3. O - PRIA
4. JL. MOH YAMIN NO. 10 PALU
Berlaku s/d 16-06-2028`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "ANDI SANTOSO",
      dateOfBirth: "1985-01-01",
      expiryDate: "2028-06-16",
    },
    expectedDateRoles: [
      { iso_date: "1985-01-01", role: "NON_EXPIRY_DATE" },
      { iso_date: "2028-06-16", role: "FIVE_YEAR_EXPIRY" },
    ],
  },
  {
    id: "SIM-02",
    label: "SIM",
    condition: "BAIK",
    description: "SIM A dengan format bulan teks bahasa Inggris",
    rawText: `KEPOLISIAN NEGARA REPUBLIK INDONESIA
DRIVING LICENSE
SURAT IZIN MENGEMUDI A
3174-9004-000215
1. RINA KARTIKA
2. JAKARTA, 15-04-1990
3. A - WANITA
Berlaku Hingga : 20 AUG 2029`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3174-9004-000215",
      fullName: "RINA KARTIKA",
      dateOfBirth: "1990-04-15",
      expiryDate: "2029-08-20",
    },
    expectedDateRoles: [
      { iso_date: "1990-04-15", role: "NON_EXPIRY_DATE" },
      { iso_date: "2029-08-20", role: "FIVE_YEAR_EXPIRY" },
    ],
  },
  {
    id: "SIM-03",
    label: "SIM",
    condition: "BAIK",
    description: "SIM B I Umum",
    rawText: `KORLANTAS POLRI
SURAT IZIN MENGEMUDI B I UMUM
3301-8205-000409
1. HENDRO PRASETYO
2. SEMARANG, 12-05-1982
Berlaku s/d 05-09-2027`,
    expected: {
      licenseClass: "B I UMUM",
      licenseNumber: "3301-8205-000409",
      fullName: "HENDRO PRASETYO",
      dateOfBirth: "1982-05-12",
      expiryDate: "2027-09-05",
    },
  },
  {
    id: "SIM-04",
    label: "SIM",
    condition: "BURAM",
    description: "SIM buram substitusi angka O->0, S->5 pada nomor & tanggal",
    rawText: `SURAT IZIN MENGEMUDI C
3242-77O7-OOOO31
1. SANDRA ZULVIKAR SYAM
2. PALU, O1-O7-1977
BERLAKU HINGGA : 16-O6-2O28`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      dateOfBirth: "1977-07-01",
      expiryDate: "2028-06-16",
    },
  },
  {
    id: "SIM-05",
    label: "SIM",
    condition: "BURAM",
    description: "SIM buram label terpotong RLAKU & substitusi digit",
    rawText: `SURAT IZIN MENGEMUDI A
3102-8811-OOO512
N4MA : BUDI DARMAWAN
TEMPAT/T6L LAHIR : BANDUNG, 11-11-1988
RLAKU HINGGA : 11-11-2O28`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3102-8811-000512",
      fullName: "BUDI DARMAWAN",
      dateOfBirth: "1988-11-11",
      expiryDate: "2028-11-11",
    },
  },
  {
    id: "SIM-06",
    label: "SIM",
    condition: "GELAP",
    description: "SIM redup nomor 14 digit tersambung tanpa strip + label berderau",
    rawText: `SURAT IZIN MENGEMUDI C
727193O5OOOO88
N4MA LENGK4P : DEWI ANGGRAENI
2. PALU, O5-O5-1993
8ERLAKU S/D : 24-O3-2O29`,
    expected: {
      licenseNumber: "7271-9305-000088",
      fullName: "DEWI ANGGRAENI",
      dateOfBirth: "1993-05-05",
      expiryDate: "2029-03-24",
    },
  },
  {
    id: "SIM-07",
    label: "SIM",
    condition: "GELAP",
    description: "SIM redup noise karakter B->8, G->6",
    rawText: `SURAT IZIN MENGEMUDI C
3578-84O8-OOOG12
N4MA : AGUS WIJAYA
2. SURABAYA, O8-O8-1984
BERL4KU HING6A : 18-O9-2O27`,
    expected: {
      licenseNumber: "3578-8408-000612",
      fullName: "AGUS WIJAYA",
      dateOfBirth: "1984-08-08",
      expiryDate: "2027-09-18",
    },
  },
  {
    id: "SIM-08",
    label: "SIM",
    condition: "MIRING",
    description: "SIM miring nilai tanggal pindah ke baris berikutnya",
    rawText: `SURAT IZIN MENGEMUDI A
7371-9103-000144
N4MA :
DAENG MAPPASESSU
TEMPAT TGL LAHIR :
MAKASSAR, 19-03-1991
BERLAKU S/D :
19-03-2029`,
    expected: {
      licenseNumber: "7371-9103-000144",
      fullName: "DAENG MAPPASESSU",
      dateOfBirth: "1991-03-19",
      expiryDate: "2029-03-19",
    },
  },
  {
    id: "SIM-09",
    label: "SIM",
    condition: "MIRING",
    description: "SIM miring tanpa titik dua dan label parsial",
    rawText: `DRIVING LICENSE C
3404-9512-000321
NAMA SITI FATIMAH
TGL LAHIR YOGYAKARTA, 12-12-1995
MASA BERLAKU 10-10-2028`,
    expected: {
      licenseNumber: "3404-9512-000321",
      fullName: "SITI FATIMAH",
      dateOfBirth: "1995-12-12",
      expiryDate: "2028-10-10",
    },
  },
  {
    id: "SIM-10",
    label: "SIM",
    condition: "MIRING",
    description: "SIM miring tanggal bulan teks terganggu",
    rawText: `SURAT IZIN MENGEMUDI C
5171-9607-000771
1. PUTU MAHENDRA
2. DENPASAR, 07-07-1996
8ERLAKU HING6A
21 AGUSTUS 2029`,
    expected: {
      licenseNumber: "5171-9607-000771",
      fullName: "PUTU MAHENDRA",
      dateOfBirth: "1996-07-07",
      expiryDate: "2029-08-21",
    },
  },

  // ==================== 10 KASUS STNK ====================
  {
    id: "STNK-01",
    label: "STNK",
    condition: "BAIK",
    description: "STNK siklus ganda lengkap kondisi baik",
    rawText: `KEPOLISIAN NEGARA REPUBLIK INDONESIA SAMSAT PALU
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DN 4589 XY
NAMA PEMILIK : ARIEL ADRIAZUL
MERK / TYPE : HONDA / VARIO 160 CBS
TAHUN PEMBUATAN : 2024
JATUH TEMPO PAJAK : 20-08-2027
BERLAKU SAMPAI : 20-08-2029`,
    expected: {
      plateNumber: "DN 4589 XY",
      ownerName: "ARIEL ADRIAZUL",
      annualDueDate: "2027-08-20",
      expiryDate: "2029-08-20",
    },
    expectedDateRoles: [
      { iso_date: "2027-08-20", role: "STNK_PKB_ANNUAL" },
      { iso_date: "2029-08-20", role: "FIVE_YEAR_EXPIRY" },
    ],
  },
  {
    id: "STNK-02",
    label: "STNK",
    condition: "BAIK",
    description: "STNK mobil pelat B dengan no polisi",
    rawText: `SURAT TANDA NOMOR KENDARAAN BERMOTOR
NO. POLISI : B 1234 KJD
NAMA PEMILIK : AHMAD SUBARJO
MERK / TIPE : TOYOTA / AVANZA 1.5 G
JATUH TEMPO PKB : 10-03-2027
MASA BERLAKU STNK : 10-03-2030`,
    expected: {
      plateNumber: "B 1234 KJD",
      ownerName: "AHMAD SUBARJO",
      annualDueDate: "2027-03-10",
      expiryDate: "2030-03-10",
    },
  },
  {
    id: "STNK-03",
    label: "STNK",
    condition: "BAIK",
    description: "STNK 5 tahunan tanpa SKPD (auto-derives PKB)",
    rawText: `SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DT 1100 XA
NAMA PEMILIK : ANDI SANTOSO
MERK / TYPE : YAMAHA / NMAX 155
BERLAKU SAMPAI : 19-09-2030`,
    expected: {
      plateNumber: "DT 1100 XA",
      ownerName: "ANDI SANTOSO",
      expiryDate: "2030-09-19",
    },
  },
  {
    id: "STNK-04",
    label: "STNK",
    condition: "BURAM",
    description: "STNK buram substitusi huruf label & angka",
    rawText: `SURAT TANDA NOMOR KENDARAAN BERMOTOR
N0M0R REGISTRAS1 : DN 3421 AB
NAMA PEM1L1K : HENDRA KUSUMA
JATUH TEMP0 PAJAK : 14-O2-2027
8ERLAKU SAMPA1 : 14-O2-2030`,
    expected: {
      plateNumber: "DN 3421 AB",
      ownerName: "HENDRA KUSUMA",
      annualDueDate: "2027-02-14",
      expiryDate: "2030-02-14",
    },
  },
  {
    id: "STNK-05",
    label: "STNK",
    condition: "BURAM",
    description: "STNK buram label terpotong TUH TEMP0 & SAMPA1",
    rawText: `SAMSAT MAKASSAR STNK
REGISTRASI : DD 8899 YZ
PEMILIK : TARIQ NASUTION
TUH TEMP0 PAJAK : 05-05-2027
BERLAKU SAMPA1 : 05-O5-2O29`,
    expected: {
      plateNumber: "DD 8899 YZ",
      ownerName: "TARIQ NASUTION",
      annualDueDate: "2027-05-05",
      expiryDate: "2029-05-05",
    },
  },
  {
    id: "STNK-06",
    label: "STNK",
    condition: "GELAP",
    description: "STNK gelap noise digit B->8, S->5 pada tanggal & pelat",
    rawText: `SURAT TANDA NOMOR KENDARAAN
N0 POLISI : D 551B XY
NAMA PEM1LIK : SITI RAHMAWATI
JATUH TEMPO PKB : 15-11-2O26
MASA BERLAKU STNK : 15-11-2O28`,
    expected: {
      plateNumber: "D 5518 XY",
      ownerName: "SITI RAHMAWATI",
      annualDueDate: "2026-11-15",
      expiryDate: "2028-11-15",
    },
  },
  {
    id: "STNK-07",
    label: "STNK",
    condition: "GELAP",
    description: "STNK gelap dengan noise tanggal bulan teks",
    rawText: `STNK KENDARAAN BERMOTOR SAMSAT
NO. REGISTRASI : L 7744 VZ
NAMA PEMILIK : RUDY HARTONO
JATUH TEMP0 PAJ4K : 22 MAR 2027
8ERLAKU S/D : 22 MAR 2O31`,
    expected: {
      plateNumber: "L 7744 VZ",
      ownerName: "RUDY HARTONO",
      annualDueDate: "2027-03-22",
      expiryDate: "2031-03-22",
    },
  },
  {
    id: "STNK-08",
    label: "STNK",
    condition: "MIRING",
    description: "STNK miring tanggal pindah baris (cross-line)",
    rawText: `SURAT TANDA NOMOR KENDARAAN
NOMOR REGISTRASI : DN 7001 CA
NAMA PEMILIK :
MARIA ULFAH
JATUH TEMPO PAJAK :
08-06-2027
BERLAKU SAMPAI :
08-06-2030`,
    expected: {
      plateNumber: "DN 7001 CA",
      ownerName: "MARIA ULFAH",
      annualDueDate: "2027-06-08",
      expiryDate: "2030-06-08",
    },
  },
  {
    id: "STNK-09",
    label: "STNK",
    condition: "MIRING",
    description: "STNK miring label terpotong tanpa titik dua",
    rawText: `SAMSAT PALU STNK
NO REGISTRASI DN 2233 EF
NAMA PEMILIK YUSUF MANSUR
JATUH TEMPO PKB 12-09-2027
BERLAKU SAMPAI 12-09-2029`,
    expected: {
      plateNumber: "DN 2233 EF",
      ownerName: "YUSUF MANSUR",
      annualDueDate: "2027-09-12",
      expiryDate: "2029-09-12",
    },
  },
  {
    id: "STNK-10",
    label: "STNK",
    condition: "MIRING",
    description: "STNK miring garis PKB & STNK berdekatan",
    rawText: `SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : KT 6012 MR
NAMA PEM1L1K : RINA KUSUMAWATI
MASA PAJAK PKB : 17-04-2027
BERL4KU SAMPAI : 17-04-2031`,
    expected: {
      plateNumber: "KT 6012 MR",
      ownerName: "RINA KUSUMAWATI",
      annualDueDate: "2027-04-17",
      expiryDate: "2031-04-17",
    },
  },

  // ==================== 10 KASUS SPPT PBB-P2 ====================
  {
    id: "PBB-01",
    label: "PBB",
    condition: "BAIK",
    description: "SPPT PBB standar bersih dengan tanggal penetapan & jatuh tempo",
    rawText: `PEMERINTAH KOTA PALU BAPENDA
SURAT PEMBERITAHUAN PAJAK TERHUTANG
PAJAK BUMI DAN BANGUNAN TAHUN PAJAK 2026
NOP : 72.71.010.001.001-0123.0
LETAK OBJEK PAJAK : JL. MOH YAMIN NO. 15 PALU
NAMA WAJIB PAJAK : BUDI SANTOSO
PBB YANG HARUS DIBAYAR : Rp 245.000
DITETAPKAN TANGGAL : 10-02-2026
TANGGAL JATUH TEMPO : 30-09-2026`,
    expected: {
      nop: "72.71.010.001.001-0123.0",
      taxYear: "2026",
      taxpayerName: "BUDI SANTOSO",
      issueDate: "2026-02-10",
      expiryDate: "2026-09-30",
    },
    expectedDateRoles: [
      { iso_date: "2026-02-10", role: "NON_EXPIRY_DATE" },
      { iso_date: "2026-09-30", role: "PBB_ANNUAL_DUE" },
    ],
  },
  {
    id: "PBB-02",
    label: "PBB",
    condition: "BAIK",
    description: "SPPT PBB Bandung NOP tanpa pemisah titik",
    rawText: `SPPT PBB-P2 TAHUN PAJAK 2026
NOP : 327301000200304510
NAMA WP : SITI AMINAH
LETAK OBJEK PAJAK : JL. DAGO NO. 88 BANDUNG
YANG HARUS DIBAYAR : Rp 612.500
TGL TERBIT : 05-03-2026
JATUH TEMPO PEMBAYARAN : 31-08-2026`,
    expected: {
      nop: "32.73.010.002.003-0451.0",
      taxYear: "2026",
      taxpayerName: "SITI AMINAH",
      issueDate: "2026-03-05",
      expiryDate: "2026-08-31",
    },
  },
  {
    id: "PBB-03",
    label: "PBB",
    condition: "BAIK",
    description: "SPPT PBB format tanggal bulan teks Indonesia",
    rawText: `SURAT PEMBERITAHUAN PAJAK TERHUTANG
PAJAK BUMI DAN BANGUNAN TAHUN 2026
NOP : 74.71.020.004.012-0089.0
NAMA WAJIB PAJAK : HASAN BASRI
DITETAPKAN : 15 FEBRUARI 2026
TGL JATUH TEMPO : 30 SEPTEMBER 2026`,
    expected: {
      nop: "74.71.020.004.012-0089.0",
      taxYear: "2026",
      taxpayerName: "HASAN BASRI",
      issueDate: "2026-02-15",
      expiryDate: "2026-09-30",
    },
  },
  {
    id: "PBB-04",
    label: "PBB",
    condition: "BURAM",
    description: "SPPT PBB buram substitusi O->0 pada NOP & tanggal jatuh tempo",
    rawText: `SPPT PAJAK BUMI DAN BANGUNAN
TAHUN PAJAK : 2O26
N0P : 72.71.O1O.OO2.OO5-O234.O
N4MA WAJIB PAJAK : NURUL HUDA
DITETAPK4N TANGGAL : 12-O2-2026
TGL JATUH TEMP0 : 3O-O9-2O26`,
    expected: {
      nop: "72.71.010.002.005-0234.0",
      taxYear: "2026",
      taxpayerName: "NURUL HUDA",
      expiryDate: "2026-09-30",
    },
  },
  {
    id: "PBB-05",
    label: "PBB",
    condition: "BURAM",
    description: "SPPT PBB buram label terpotong TUH TEMP0 & S->5, B->8",
    rawText: `SPPT PBB TAHUN PAJAK 2026
N0P : 31.74.O3O.OO8.OO9-B542.O
NAMA WP : EKO PRASETYO
TUH TEMP0 PEMBAYARAN : 31-O8-2O26`,
    expected: {
      nop: "31.74.030.008.009-8542.0",
      taxYear: "2026",
      taxpayerName: "EKO PRASETYO",
      expiryDate: "2026-08-31",
    },
  },
  {
    id: "PBB-06",
    label: "PBB",
    condition: "GELAP",
    description: "SPPT PBB gelap label berderau dan angka I->1, G->6",
    rawText: `SURAT PEMBERITAHUAN PAJAK TERHUTANG PBB-P2
TAHUN PAJ4K : 202G
NOP : 35.78.0I0.00G.002-0115.0
N4MA WAJIB PAJ4K : FITRI HANDAYANI
TANGGAL JATUH TEMP0 : 30-O9-202G`,
    expected: {
      nop: "35.78.010.006.002-0115.0",
      taxYear: "2026",
      taxpayerName: "FITRI HANDAYANI",
      expiryDate: "2026-09-30",
    },
  },
  {
    id: "PBB-07",
    label: "PBB",
    condition: "GELAP",
    description: "SPPT PBB gelap batas pembayaran & tahun pajak berderau",
    rawText: `PAJAK BUMI DAN BANGUNAN TAHUN 2O26
N0P : 73.71.015.003.004-0091.0
WAJIB PAJAK : ARIF BUDIMAN
DITETAPKAN : 01-02-2026
BATAS PEMBAYARAN : 25-O9-2O26`,
    expected: {
      nop: "73.71.015.003.004-0091.0",
      taxYear: "2026",
      taxpayerName: "ARIF BUDIMAN",
      expiryDate: "2026-09-25",
    },
  },
  {
    id: "PBB-08",
    label: "PBB",
    condition: "MIRING",
    description: "SPPT PBB miring jatuh tempo & wajib pajak pindah baris",
    rawText: `SURAT PEMBERITAHUAN PAJAK TERHUTANG PBB
TAHUN PAJAK : 2026
NOP :
72.71.010.005.008-0312.0
NAMA WAJIB PAJAK :
LESTARI WIDOWATI
TGL JATUH TEMPO :
30-09-2026`,
    expected: {
      nop: "72.71.010.005.008-0312.0",
      taxYear: "2026",
      taxpayerName: "LESTARI WIDOWATI",
      expiryDate: "2026-09-30",
    },
  },
  {
    id: "PBB-09",
    label: "PBB",
    condition: "MIRING",
    description: "SPPT PBB miring tanpa titik dua dan label parsial",
    rawText: `SPPT PBB-P2 TAHUN PAJAK 2026
NOP 51.71.010.007.002-0190.0
WAJIB PAJAK I MADE SUARDIKA
JATUH TEMPO 31-08-2026`,
    expected: {
      nop: "51.71.010.007.002-0190.0",
      taxYear: "2026",
      taxpayerName: "I MADE SUARDIKA",
      expiryDate: "2026-08-31",
    },
  },
  {
    id: "PBB-10",
    label: "PBB",
    condition: "MIRING",
    description: "SPPT PBB miring gabungan derau label & angka",
    rawText: `PAJAK BUMI DAN BANGUNAN TAHUN PAJAK 2026
N0P : 72.71.O4O.OO3.OO1-O45O.O
N4M4 WAJIB PAJAK : RAHMAT HIDAYAT
DITETAPK4N TANGGAL : 20-02-2026
JATUH TEMP0 : 15 OKTOBER 2026`,
    expected: {
      nop: "72.71.040.003.001-0450.0",
      taxYear: "2026",
      taxpayerName: "RAHMAT HIDAYAT",
      issueDate: "2026-02-20",
      expiryDate: "2026-10-15",
    },
  },
];

function evaluateDocumentAndDateRoleClassification() {
  const classes: DocumentType[] = ["SIM", "STNK", "PBB"];
  const docMatrix: Record<DocumentType, Record<DocumentType, number>> = {
    SIM: { SIM: 0, STNK: 0, PBB: 0 },
    STNK: { SIM: 0, STNK: 0, PBB: 0 },
    PBB: { SIM: 0, STNK: 0, PBB: 0 },
  };

  let docCorrect = 0;
  let manualFlagCount = 0;
  let dateRoleTotal = 0;
  let dateRoleCorrect = 0;

  for (const item of BENCHMARK_CASES) {
    const res = classifyDocumentText(item.rawText);
    docMatrix[item.label][res.predicted_type] += 1;
    if (res.predicted_type === item.label) docCorrect += 1;
    if (res.needs_manual_selection) manualFlagCount += 1;

    if (item.expectedDateRoles) {
      const dr = classifyDateRoles(item.rawText, item.label);
      for (const expDr of item.expectedDateRoles) {
        dateRoleTotal += 1;
        const found = dr.candidates.find((c) => c.iso_date === expDr.iso_date);
        if (found && found.predicted_role === expDr.role) {
          dateRoleCorrect += 1;
        }
      }
    }
  }

  console.log("===============================================================================");
  console.log("1. EVALUASI KLASIFIKASI DOKUMEN (SIM, STNK, PBB) & 4 PERAN TANGGAL");
  console.log("===============================================================================");
  console.log(`Total Sampel Uji             : ${BENCHMARK_CASES.length}`);
  console.log(
    `Akurasi Jenis Dokumen        : ${docCorrect}/${BENCHMARK_CASES.length} (${(
      (docCorrect / BENCHMARK_CASES.length) *
      100
    ).toFixed(2)}%)`
  );
  console.log(
    `Akurasi Pemilah Peran Tanggal: ${dateRoleCorrect}/${dateRoleTotal} (${(
      (dateRoleCorrect / dateRoleTotal) *
      100
    ).toFixed(2)}%)`
  );
  console.log(`Confidence < 0.70 (HITL Flag): ${manualFlagCount} kasus\n`);

  console.log("Confusion Matrix (Baris = Aktual, Kolom = Prediksi):");
  console.log("Actual\\Pred |  SIM | STNK |  PBB");
  console.log("------------+------+------+-----");
  for (const actual of classes) {
    const row = docMatrix[actual];
    console.log(
      `${actual.padEnd(11)} | ${String(row.SIM).padStart(4)} | ${String(
        row.STNK
      ).padStart(4)} | ${String(row.PBB).padStart(4)}`
    );
  }
  console.log("");
}

function normalizeCompareValue(val: unknown): string {
  return String(val ?? "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function computeMcNemar(
  aCorrect: boolean[],
  bCorrect: boolean[]
): { n01: number; n10: number; chi2: number; significant: boolean } {
  let n01 = 0; // A salah, B benar
  let n10 = 0; // A benar, B salah
  for (let i = 0; i < aCorrect.length; i++) {
    if (!aCorrect[i] && bCorrect[i]) n01 += 1;
    if (aCorrect[i] && !bCorrect[i]) n10 += 1;
  }
  const denom = n01 + n10;
  const chi2 =
    denom === 0 ? 0 : Math.pow(Math.abs(n01 - n10) - 1, 2) / denom;
  return {
    n01,
    n10,
    chi2: Math.round(chi2 * 1000) / 1000,
    significant: chi2 > 3.841,
  };
}

function evaluateAblationStudy() {
  const modes: ExtractionMode[] = ["BASELINE", "BASELINE_NORM", "HYBRID"];
  const conditions: ImageCondition[] = ["BAIK", "BURAM", "GELAP", "MIRING"];

  console.log("===============================================================================");
  console.log("2. STUDI ABLASI 3 SKEMA (BASELINE vs BASELINE_NORM vs DUAL-METRIC HYBRID) + MCNEMAR");
  console.log("===============================================================================");

  const perModeFieldCorrect: Record<ExtractionMode, boolean[]> = {
    BASELINE: [],
    BASELINE_NORM: [],
    HYBRID: [],
  };

  interface ModeStats {
    tp: number;
    fp: number;
    fn: number;
    total: number;
    latencyTotalMs: number;
    byCondition: Record<ImageCondition, { total: number; matched: number }>;
    byDoc: Record<DocumentType, { total: number; matched: number }>;
  }

  const stats: Record<ExtractionMode, ModeStats> = {
    BASELINE: {
      tp: 0, fp: 0, fn: 0, total: 0, latencyTotalMs: 0,
      byCondition: { BAIK: { total: 0, matched: 0 }, BURAM: { total: 0, matched: 0 }, GELAP: { total: 0, matched: 0 }, MIRING: { total: 0, matched: 0 } },
      byDoc: { SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 }, PBB: { total: 0, matched: 0 } },
    },
    BASELINE_NORM: {
      tp: 0, fp: 0, fn: 0, total: 0, latencyTotalMs: 0,
      byCondition: { BAIK: { total: 0, matched: 0 }, BURAM: { total: 0, matched: 0 }, GELAP: { total: 0, matched: 0 }, MIRING: { total: 0, matched: 0 } },
      byDoc: { SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 }, PBB: { total: 0, matched: 0 } },
    },
    HYBRID: {
      tp: 0, fp: 0, fn: 0, total: 0, latencyTotalMs: 0,
      byCondition: { BAIK: { total: 0, matched: 0 }, BURAM: { total: 0, matched: 0 }, GELAP: { total: 0, matched: 0 }, MIRING: { total: 0, matched: 0 } },
      byDoc: { SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 }, PBB: { total: 0, matched: 0 } },
    },
  };

  for (const mode of modes) {
    for (const item of BENCHMARK_CASES) {
      const startNs = process.hrtime.bigint();
      const result = extractDocumentInformation(
        item.rawText,
        item.label,
        mode
      ) as unknown as Record<string, unknown>;
      const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      stats[mode].latencyTotalMs += elapsedMs;

      for (const [field, expectedVal] of Object.entries(item.expected)) {
        const gotNorm = normalizeCompareValue(result[field]);
        const expNorm = normalizeCompareValue(expectedVal);
        const isMatch = gotNorm === expNorm;

        perModeFieldCorrect[mode].push(isMatch);
        stats[mode].total += 1;
        stats[mode].byCondition[item.condition].total += 1;
        stats[mode].byDoc[item.label].total += 1;

        if (isMatch) {
          stats[mode].tp += 1;
          stats[mode].byCondition[item.condition].matched += 1;
          stats[mode].byDoc[item.label].matched += 1;
        } else if (gotNorm.length > 0) {
          stats[mode].fp += 1;
          stats[mode].fn += 1;
        } else {
          stats[mode].fn += 1;
        }

        if (!isMatch && mode === "HYBRID") {
          console.warn(
            `[HYBRID MISS] ${item.id}.${field}: expected="${expectedVal}", got="${result[field]}"`
          );
        }
      }
    }
  }

  console.log(
    "\nSkema         | Exact-Match       | Precision | Recall  | F1-Score | Latency/Dok"
  );
  console.log(
    "--------------+-------------------+-----------+---------+----------+------------"
  );
  for (const mode of modes) {
    const s = stats[mode];
    const exactAcc = (s.tp / s.total) * 100;
    const prec = s.tp + s.fp === 0 ? 0 : (s.tp / (s.tp + s.fp)) * 100;
    const rec = s.tp + s.fn === 0 ? 0 : (s.tp / (s.tp + s.fn)) * 100;
    const f1 = prec + rec === 0 ? 0 : (2 * prec * rec) / (prec + rec);
    const avgLatency = s.latencyTotalMs / BENCHMARK_CASES.length;

    console.log(
      `${mode.padEnd(13)} | ${`${s.tp}/${s.total} (${exactAcc.toFixed(1)}%)`.padEnd(17)} | ${`${prec.toFixed(1)}%`.padStart(9)} | ${`${rec.toFixed(1)}%`.padStart(7)} | ${`${f1.toFixed(1)}%`.padStart(8)} | ${avgLatency.toFixed(3)} ms`
    );
  }

  console.log("\nExact-Match per Kondisi Citra (Baik, Buram, Gelap, Miring):");
  console.log("Skema         | Baik   | Buram  | Gelap  | Miring | SIM    | STNK   | PBB");
  console.log("--------------+--------+--------+--------+--------+--------+--------+-------");
  for (const mode of modes) {
    const s = stats[mode];
    const condCols = conditions
      .map((c) => `${((s.byCondition[c].matched / s.byCondition[c].total) * 100).toFixed(1)}%`.padEnd(6))
      .join(" | ");
    const docCols = (["SIM", "STNK", "PBB"] as DocumentType[])
      .map((d) => `${((s.byDoc[d].matched / s.byDoc[d].total) * 100).toFixed(1)}%`.padEnd(6))
      .join(" | ");
    console.log(`${mode.padEnd(13)} | ${condCols} | ${docCols}`);
  }

  const mcBaseVsHyb = computeMcNemar(perModeFieldCorrect.BASELINE, perModeFieldCorrect.HYBRID);
  const mcNormVsHyb = computeMcNemar(perModeFieldCorrect.BASELINE_NORM, perModeFieldCorrect.HYBRID);
  console.log("\nUji Statistik McNemar Berpasangan (Batas kritis chi2 = 3.841, alpha = 0.05):");
  console.log(
    `- BASELINE vs HYBRID      : n01=${mcBaseVsHyb.n01}, n10=${mcBaseVsHyb.n10}, chi2=${mcBaseVsHyb.chi2} -> ${
      mcBaseVsHyb.significant ? "SIGNIFIKAN (p < 0.05)" : "Tidak signifikan"
    }`
  );
  console.log(
    `- BASELINE_NORM vs HYBRID : n01=${mcNormVsHyb.n01}, n10=${mcNormVsHyb.n10}, chi2=${mcNormVsHyb.chi2} -> ${
      mcNormVsHyb.significant ? "SIGNIFIKAN (p < 0.05)" : "Tidak signifikan"
    }\n`
  );
}

evaluateDocumentAndDateRoleClassification();
evaluateAblationStudy();
