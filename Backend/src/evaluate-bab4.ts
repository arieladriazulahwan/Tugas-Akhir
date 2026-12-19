import { classifyDocumentText, DocumentType } from "./services/classification.service";
import {
  extractDocumentInformation,
  ExtractionMode,
} from "./services/information-extraction.service";

interface BenchmarkCase {
  id: string;
  label: DocumentType;
  condition: "CLEAN" | "NOISY";
  description: string;
  rawText: string;
  expected: Record<string, string | null>;
}

const BENCHMARK_CASES: BenchmarkCase[] = [
  // ==================== KTP-EL (10 Kasus: 5 Clean, 5 Noisy) ====================
  {
    id: "KTP-01",
    label: "KTP",
    condition: "CLEAN",
    description: "KTP-el standar bersih lengkap",
    rawText: `
PROVINSI SULAWESI TENGGARA
KOTA KENDARI
NIK : 7471010107770001
Nama : SANDRA ZULVIKAR SYAM
Tempat/Tgl Lahir : KENDARI, 01-07-1977
Jenis Kelamin : LAKI-LAKI
Alamat : JL. LAUTE NO. 92
Agama : ISLAM
Status Perkawinan : KAWIN
Pekerjaan : PEGAWAI NEGERI SIPIL
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "7471010107770001",
      fullName: "SANDRA ZULVIKAR SYAM",
      dateOfBirth: "1977-07-01",
      address: "JL. LAUTE NO. 92",
    },
  },
  {
    id: "KTP-02",
    label: "KTP",
    condition: "CLEAN",
    description: "KTP-el Jawa Barat Kabupaten Bandung",
    rawText: `
PROVINSI JAWA BARAT
KABUPATEN BANDUNG
NIK : 3204121508920003
Nama : BUDI SANTOSO
Tempat/Tgl Lahir : BANDUNG, 15-08-1992
Jenis Kelamin : LAKI-LAKI
Alamat : JL. SUKASARI NO. 12 RT 003 RW 005
Agama : ISLAM
Status Perkawinan : BELUM KAWIN
Pekerjaan : KARYAWAN SWASTA
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "3204121508920003",
      fullName: "BUDI SANTOSO",
      dateOfBirth: "1992-08-15",
      address: "JL. SUKASARI NO. 12 RT 003 RW 005",
    },
  },
  {
    id: "KTP-03",
    label: "KTP",
    condition: "CLEAN",
    description: "KTP-el DKI Jakarta wanita",
    rawText: `
PROVINSI DKI JAKARTA
JAKARTA SELATAN
NIK : 3174056204950002
Nama : SITI RAHMAWATI
Tempat/Tgl Lahir : JAKARTA, 22-04-1995
Jenis Kelamin : PEREMPUAN
Alamat : JL. KEMANG TIMUR NO. 8
RT/RW : 001/004
Kel/Desa : BANGKA
Kecamatan : MAMPANG PRAPATAN
Status Perkawinan : KAWIN
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "3174056204950002",
      fullName: "SITI RAHMAWATI",
      dateOfBirth: "1995-04-22",
      address: "JL. KEMANG TIMUR NO. 8",
    },
  },
  {
    id: "KTP-04",
    label: "KTP",
    condition: "CLEAN",
    description: "KTP-el dengan tanggal format nama bulan Indonesia",
    rawText: `
KARTU TANDA PENDUDUK
PROVINSI JAWA TIMUR
KOTA SURABAYA
NIK : 3578011011900004
Nama : ANDI WIJAYA
Tempat/Tgl Lahir : SURABAYA, 10 NOVEMBER 1990
Jenis Kelamin : LAKI-LAKI
Alamat : JL. DARMO INDAH NO. 45
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "3578011011900004",
      fullName: "ANDI WIJAYA",
      dateOfBirth: "1990-11-10",
      address: "JL. DARMO INDAH NO. 45",
    },
  },
  {
    id: "KTP-05",
    label: "KTP",
    condition: "CLEAN",
    description: "KTP-el Yogyakarta mahasiswa",
    rawText: `
PROVINSI DI YOGYAKARTA
KABUPATEN SLEMAN
NIK : 3404072505010007
Nama : RINA KUSUMAWATI
Tempat/Tgl Lahir : SLEMAN, 25-05-2001
Jenis Kelamin : PEREMPUAN
Alamat : JL. KALIURANG KM 7
Pekerjaan : PELAJAR/MAHASISWA
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "3404072505010007",
      fullName: "RINA KUSUMAWATI",
      dateOfBirth: "2001-05-25",
      address: "JL. KALIURANG KM 7",
    },
  },
  {
    id: "KTP-06",
    label: "KTP",
    condition: "NOISY",
    description: "KTP-el label & NIK berderau (N1K, N4ma, T6l, O->0)",
    rawText: `
PROVINSI SULAWESI TENGGARA
KOTA KENDARI
N1K : 7471O1O1O777OOO1
N4ma : SANDRA ZULVIKAR SYAM
Tempat/T6l Lah1r : KENDARI, O1-O7-1977
Jen1s Kelam1n : LAKI-LAKI
Al4mat : JL. LAUTE NO. 92
Status Perkaw1nan : KAWIN
Kewarganegaraan : WNI
`,
    expected: {
      nik: "7471010107770001",
      fullName: "SANDRA ZULVIKAR SYAM",
      dateOfBirth: "1977-07-01",
      address: "JL. LAUTE NO. 92",
    },
  },
  {
    id: "KTP-07",
    label: "KTP",
    condition: "NOISY",
    description: "KTP-el derau substitusi huruf I->1, B->8, S->5",
    rawText: `
PROVINSI JAWA TENGAH
KOTA SEMARANG
N1K : 3374O812O685OOOB
N4MA : HENDRA PRATAMA
Tempat T6l Lahir : SEMARANG, 12-O6-1985
Al4mat : JL. PANDANARAN NO. 14
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`,
    expected: {
      nik: "3374081206850008",
      fullName: "HENDRA PRATAMA",
      dateOfBirth: "1985-06-12",
      address: "JL. PANDANARAN NO. 14",
    },
  },
  {
    id: "KTP-08",
    label: "KTP",
    condition: "NOISY",
    description: "KTP-el tanpa titik dua pada label & salah eja ringan",
    rawText: `
PROVINSI BALI
KOTA DENPASAR
NIK : 5171020309940005
NAMA PUTU MAHENDRA
TEMPAT TGL LAHIR DENPASAR, 03-09-1994
ALAMAT JL. GATOT SUBROTO NO. 21
STATUS PERKAWINAN : BELUM KAWIN
SEUMUR HIDUP
`,
    expected: {
      nik: "5171020309940005",
      fullName: "PUTU MAHENDRA",
      dateOfBirth: "1994-09-03",
      address: "JL. GATOT SUBROTO NO. 21",
    },
  },
  {
    id: "KTP-09",
    label: "KTP",
    condition: "NOISY",
    description: "KTP-el dengan noise angka tanggal lahir O/S/G",
    rawText: `
PROVINSI SUMATERA UTARA
KOTA MEDAN
N1K : 1271042SO889OOO2
N4ma : TARIQ NASUTION
Tempat/Tgl Lah1r : MEDAN, 25-O8-1989
Alam4t : JL. SISINGAMANGARAJA NO. 33
Kewarganegaraan : WNI
Seumur Hidup
`,
    expected: {
      nik: "1271042508890002",
      fullName: "TARIQ NASUTION",
      dateOfBirth: "1989-08-25",
      address: "JL. SISINGAMANGARAJA NO. 33",
    },
  },
  {
    id: "KTP-10",
    label: "KTP",
    condition: "NOISY",
    description: "KTP-el label campur noise",
    rawText: `
PROVINSI SULAWESI SELATAN
KOTA MAKASSAR
N1K : 73711O19O391OOO9
N4MA : DAENG MAPPASESSU
TEMPAT/T6L LAH1R : MAKASSAR, 19-O3-1991
ALAM4T : JL. AP PETTARANI NO. 77
SEUMUR HIDUP
`,
    expected: {
      nik: "7371101903910009",
      fullName: "DAENG MAPPASESSU",
      dateOfBirth: "1991-03-19",
      address: "JL. AP PETTARANI NO. 77",
    },
  },

  // ==================== SIM (10 Kasus: 5 Clean, 5 Noisy) ====================
  {
    id: "SIM-01",
    label: "SIM",
    condition: "CLEAN",
    description: "SIM C standar lengkap",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI C
3242-7707-000031
1. SANDRA ZULVIKAR SYAM
2. KENDARI, 01-07-1977
3. O - PRIA
4. JL. LAUTE NO. 92
5. PEGAWAI NEGERI
Berlaku s/d 16-06-2028
`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      expiryDate: "2028-06-16",
    },
  },
  {
    id: "SIM-02",
    label: "SIM",
    condition: "CLEAN",
    description: "SIM A bersih dengan DRIVING LICENSE",
    rawText: `
INDONESIA DRIVING LICENSE
SURAT IZIN MENGEMUDI A
3171-8812-000492
1. AHMAD FAUZI
2. BANDUNG, 12-08-1988
3. A - PRIA
4. JL. MERDEKA NO. 10 BANDUNG
5. PEGAWAI SWASTA
Berlaku Hingga : 25-03-2029
`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3171-8812-000492",
      fullName: "AHMAD FAUZI",
      expiryDate: "2029-03-25",
    },
  },
  {
    id: "SIM-03",
    label: "SIM",
    condition: "CLEAN",
    description: "SIM B I kendaraan besar",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI B I
3310-8105-000215
1. JOKO SUSANTO
2. SURABAYA, 05-05-1981
3. PRIA
4. JL. BASUKI RAHMAT NO. 40
Berlaku s/d 14-09-2030
`,
    expected: {
      licenseClass: "B I",
      licenseNumber: "3310-8105-000215",
      fullName: "JOKO SUSANTO",
      expiryDate: "2030-09-14",
    },
  },
  {
    id: "SIM-04",
    label: "SIM",
    condition: "CLEAN",
    description: "SIM C wanita tanggal format bulan teks Inggris",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
DRIVING LICENSE C
3175-9402-000881
1. DEWI ANGGRAINI
2. JAKARTA, 18-02-1994
3. B - WANITA
4. JL. TEBET BARAT NO. 15
Berlaku s/d 18 AUG 2029
`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3175-9402-000881",
      fullName: "DEWI ANGGRAINI",
      expiryDate: "2029-08-18",
    },
  },
  {
    id: "SIM-05",
    label: "SIM",
    condition: "CLEAN",
    description: "SIM A dengan format angka 14 digit tanpa tanda hubung",
    rawText: `
KORLANTAS POLRI
SURAT IZIN MENGEMUDI A
35789103000442
1. RIZKY RAMADHAN
2. MALANG, 03-11-1991
3. PRIA
4. JL. IGEN NO. 3
Berlaku s/d 03-11-2027
`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3578-9103-000442",
      fullName: "RIZKY RAMADHAN",
      expiryDate: "2027-11-03",
    },
  },
  {
    id: "SIM-06",
    label: "SIM",
    condition: "NOISY",
    description: "SIM berderau nomor O->0, label N4MA dan 8ERLAKU HING6A",
    rawText: `
SURAT IZIN MENGEMUDI C
3242-77O7-OOOO31
N4MA : SANDRA ZULVIKAR SYAM
TEMPAT/T6L LAHIR : KENDARI, O1-O7-1977
8ERLAKU HING6A : 16-O6-2O28
`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      expiryDate: "2028-06-16",
    },
  },
  {
    id: "SIM-07",
    label: "SIM",
    condition: "NOISY",
    description: "SIM C label masa berlaku rusak parah tanpa label eksplisit",
    rawText: `
DRIVING LICENSE
SURAT IZIN MENGEMUDI C
3242-7707-000031
1. SANDRA ZULVIKAR SYAM
2. KENDARI, 01-07-1977
3. A-PRIA
PT 4 JL LAUTE NO. 92
A3 AA mo. 16.06.2028
`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3242-7707-000031",
      fullName: "SANDRA ZULVIKAR SYAM",
      expiryDate: "2028-06-16",
    },
  },
  {
    id: "SIM-08",
    label: "SIM",
    condition: "NOISY",
    description: "SIM A dengan noise label M4SA 8ERLAKU & digit I/O",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI A
3171-BB12-OOO492
N4MA : AHMAD FAUZI
TTL : BANDUNG, 12-O8-1988
M4SA 8ERLAKU : 25-O3-2O29
`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3171-8812-000492",
      fullName: "AHMAD FAUZI",
      expiryDate: "2029-03-25",
    },
  },
  {
    id: "SIM-09",
    label: "SIM",
    condition: "NOISY",
    description: "SIM C dengan derau header SURA7 IZ1N MENGEMUD1",
    rawText: `
KORLANTAS POLRI
SURAT IZIN MENGEMUDI C
3471-9OO4-OOO123
N4MA LENGK4P : FARHAN HAKIM
TEMPAT T6L LAH1R : YOGYAKARTA, O4-O9-1990
8ERLAKU S/D : 11-12-2O28
`,
    expected: {
      licenseClass: "C",
      licenseNumber: "3471-9004-000123",
      fullName: "FARHAN HAKIM",
      expiryDate: "2028-12-11",
    },
  },
  {
    id: "SIM-10",
    label: "SIM",
    condition: "NOISY",
    description: "SIM A dengan huruf S/I/B substitusi pada nomor dan tanggal",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI A
357B-S201-OOO771
N4MA : BAYU ANGGARA
8ERLAKU SAMP41 : 2O-O5-2O3O
`,
    expected: {
      licenseClass: "A",
      licenseNumber: "3578-5201-000771",
      fullName: "BAYU ANGGARA",
      expiryDate: "2030-05-20",
    },
  },

  // ==================== STNK (10 Kasus: 5 Clean, 5 Noisy) ====================
  {
    id: "STNK-01",
    label: "STNK",
    condition: "CLEAN",
    description: "STNK motor standar bersih siklus ganda",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DT 4589 XY
NAMA PEMILIK : SANDRA ZULVIKAR SYAM
ALAMAT : JL LAUTE NO 92 MANDONGA KENDARI
MERK / TYPE : HONDA / VARIO 160 CBS
TAHUN PEMBUATAN : 2024
NOMOR RANGKA : MH1KF0112RK123456
NOMOR MESIN : KF01E1123456
JATUH TEMPO PAJAK : 20-08-2026
BERLAKU SAMPAI : 20-08-2029
`,
    expected: {
      plateNumber: "DT 4589 XY",
      ownerName: "SANDRA ZULVIKAR SYAM",
      annualDueDate: "2026-08-20",
      expiryDate: "2029-08-20",
    },
  },
  {
    id: "STNK-02",
    label: "STNK",
    condition: "CLEAN",
    description: "STNK mobil DKI Jakarta Samsat",
    rawText: `
SURAT TANDA NOMOR KENDARAAN
SAMSAT JAKARTA SELATAN
NOMOR REGISTRASI : B 1234 KJL
NAMA PEMILIK : SITI RAHMAWATI
ALAMAT : JL KEMANG TIMUR NO 8
MERK / TYPE : TOYOTA / AVANZA 1.5 G
NOMOR RANGKA : MHKM5EA3JPK001122
NOMOR MESIN : 2NRG112233
JATUH TEMPO PKB : 15-11-2026
BERLAKU SAMPAI : 15-11-2030
`,
    expected: {
      plateNumber: "B 1234 KJL",
      ownerName: "SITI RAHMAWATI",
      annualDueDate: "2026-11-15",
      expiryDate: "2030-11-15",
    },
  },
  {
    id: "STNK-03",
    label: "STNK",
    condition: "CLEAN",
    description: "STNK motor Bandung NO. POLISI",
    rawText: `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
SAMSAT KOTA BANDUNG
NO. POLISI : D 4567 ABC
NAMA PEMILIK : BUDI SANTOSO
MERK / TIPE : YAMAHA / NMAX 155
TAHUN PEMBUATAN : 2023
NOMOR RANGKA : MH3SG5620PK554433
NOMOR MESIN : G3L8E009988
JATUH TEMPO PAJAK : 05-05-2027
MASA BERLAKU STNK : 05-05-2028
`,
    expected: {
      plateNumber: "D 4567 ABC",
      ownerName: "BUDI SANTOSO",
      annualDueDate: "2027-05-05",
      expiryDate: "2028-05-05",
    },
  },
  {
    id: "STNK-04",
    label: "STNK",
    condition: "CLEAN",
    description: "STNK dengan nama bulan dwibahasa Indonesia/Inggris",
    rawText: `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : AB 7890 EF
NAMA PEMILIK : RINA KUSUMAWATI
MERK / TYPE : HONDA / SCOOPY
NOMOR RANGKA : MH1JM8111MK776655
NOMOR MESIN : JM81E223344
JATUH TEMPO PAJAK : 15 AGS / AUG 2027
BERLAKU SAMPAI : 15 AGS / AUG 2030
`,
    expected: {
      plateNumber: "AB 7890 EF",
      ownerName: "RINA KUSUMAWATI",
      annualDueDate: "2027-08-15",
      expiryDate: "2030-08-15",
    },
  },
  {
    id: "STNK-05",
    label: "STNK",
    condition: "CLEAN",
    description: "STNK Surabaya dengan format tanggal SWDKLLJ & PKB",
    rawText: `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NO. REGISTRASI : L 9012 ZX
NAMA PEMILIK : ANDI WIJAYA
MERK / TYPE : HONDA / BRIO SATYA
NOMOR RANGKA : MHRDD1850PJ004455
NOMOR MESIN : L12B3001122
TANGGAL PEMBAYARAN : 10-03-2027
BERLAKU SAMPAI : 10-03-2031
`,
    expected: {
      plateNumber: "L 9012 ZX",
      ownerName: "ANDI WIJAYA",
      annualDueDate: "2027-03-10",
      expiryDate: "2031-03-10",
    },
  },
  {
    id: "STNK-06",
    label: "STNK",
    condition: "NOISY",
    description: "STNK berderau N0M0R REGISTRAS1, NAMA PEM1L1K, JATUH TEMP0 PAJAK",
    rawText: `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
N0M0R REGISTRAS1 : DT 4589 XY
NAMA PEM1L1K : SANDRA ZULVIKAR SYAM
JATUH TEMP0 PAJAK : 20-08-2026
8ERLAKU SAMPA1 : 20-08-2029
`,
    expected: {
      plateNumber: "DT 4589 XY",
      ownerName: "SANDRA ZULVIKAR SYAM",
      annualDueDate: "2026-08-20",
      expiryDate: "2029-08-20",
    },
  },
  {
    id: "STNK-07",
    label: "STNK",
    condition: "NOISY",
    description: "STNK label pajak & masa berlaku bertypo serta angka O->0",
    rawText: `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NO REG1STRAS1 : B 5678 TRK
N4MA PEM1LIK : DEDI KURNIAWAN
JATUH TEMP0 PKB : 12-O4-2O27
M4SA 8ERL4KU : 12-O4-2O31
`,
    expected: {
      plateNumber: "B 5678 TRK",
      ownerName: "DEDI KURNIAWAN",
      annualDueDate: "2027-04-12",
      expiryDate: "2031-04-12",
    },
  },
  {
    id: "STNK-08",
    label: "STNK",
    condition: "NOISY",
    description: "STNK label hilang, dua tanggal tanpa label eksplisit (heuristik)",
    rawText: `
SURAT TANDA NOMOR KENDARAAN
SAMSAT KENDARI
DT 1122 KL
NAMA PEM1L1K : LA ODE ARIF
MERK TIPE : SUZUKI / ERTIGA
14-09-2027
14-09-2031
`,
    expected: {
      plateNumber: "DT 1122 KL",
      ownerName: "LA ODE ARIF",
      annualDueDate: "2027-09-14",
      expiryDate: "2031-09-14",
    },
  },
  {
    id: "STNK-09",
    label: "STNK",
    condition: "NOISY",
    description: "STNK label PKB dan plat menggunakan digit substitution",
    rawText: `
STNK KENDARAAN BERMOTOR
N0 P0L1S1 : DD 3344 MM
N4MA PEMIL1K : RAHMAT HIDAYAT
8ERLAKU PKB : O7-1O-2O26
8ERLAKU S/D : O7-1O-2O29
`,
    expected: {
      plateNumber: "DD 3344 MM",
      ownerName: "RAHMAT HIDAYAT",
      annualDueDate: "2026-10-07",
      expiryDate: "2029-10-07",
    },
  },
  {
    id: "STNK-10",
    label: "STNK",
    condition: "NOISY",
    description: "STNK dengan derau ringan pada merk, rangka, dan tanggal",
    rawText: `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
N0 REGISTRAS1 : F 8899 GH
NAMA PEM1LIK : NINA SEPTIANI
MERK / TIPE : HONDA / BEAT STREET
JATUH TEMP0 PAJAK : 28-O2-2O27
8ERLAKU SAMPA1 : 28-O2-2O3O
`,
    expected: {
      plateNumber: "F 8899 GH",
      ownerName: "NINA SEPTIANI",
      annualDueDate: "2027-02-28",
      expiryDate: "2030-02-28",
    },
  },
];

function evaluateClassification() {
  const classes: DocumentType[] = ["KTP", "SIM", "STNK"];
  const matrix: Record<DocumentType, Record<DocumentType, number>> = {
    KTP: { KTP: 0, SIM: 0, STNK: 0 },
    SIM: { KTP: 0, SIM: 0, STNK: 0 },
    STNK: { KTP: 0, SIM: 0, STNK: 0 },
  };

  let correct = 0;
  let manualFlagCount = 0;

  for (const item of BENCHMARK_CASES) {
    const res = classifyDocumentText(item.rawText);
    matrix[item.label][res.predicted_type] += 1;
    if (res.predicted_type === item.label) correct += 1;
    if (res.needs_manual_selection) manualFlagCount += 1;
  }

  console.log("=========================================================================");
  console.log("1. EVALUASI KLASIFIKASI DOKUMEN (3 KELAS: KTP-el, SIM, STNK)");
  console.log("=========================================================================");
  console.log(`Total Sampel Uji      : ${BENCHMARK_CASES.length}`);
  console.log(
    `Akurasi Keseluruhan   : ${correct}/${BENCHMARK_CASES.length} (${(
      (correct / BENCHMARK_CASES.length) *
      100
    ).toFixed(2)}%)`
  );
  console.log(`Confidence < 0.70 Flag: ${manualFlagCount} kasus\n`);

  console.log("Confusion Matrix (Baris = Aktual, Kolom = Prediksi):");
  console.log("Actual\\Pred |  KTP |  SIM | STNK");
  console.log("------------+------+------+-----");
  for (const actual of classes) {
    const row = matrix[actual];
    console.log(
      `${actual.padEnd(11)} | ${String(row.KTP).padStart(4)} | ${String(
        row.SIM
      ).padStart(4)} | ${String(row.STNK).padStart(4)}`
    );
  }

  console.log("\nMetrik per Kelas:");
  console.log("Kelas | Precision | Recall   | F1-Score");
  console.log("------+-----------+----------+---------");
  let macroF1 = 0;
  for (const cls of classes) {
    const tp = matrix[cls][cls];
    const fp = classes
      .filter((c) => c !== cls)
      .reduce((acc, other) => acc + matrix[other][cls], 0);
    const fn = classes
      .filter((c) => c !== cls)
      .reduce((acc, other) => acc + matrix[cls][other], 0);

    const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
    const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
    const f1 =
      precision + recall === 0
        ? 0
        : (2 * precision * recall) / (precision + recall);
    macroF1 += f1;

    console.log(
      `${cls.padEnd(5)} | ${(precision * 100).toFixed(2).padStart(8)}% | ${(
        recall * 100
      )
        .toFixed(2)
        .padStart(7)}% | ${(f1 * 100).toFixed(2).padStart(7)}%`
    );
  }
  console.log(`Macro-Average F1-Score: ${((macroF1 / 3) * 100).toFixed(2)}%\n`);
}

function normalizeCompareValue(val: unknown): string {
  return String(val ?? "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

function evaluateExtractionModes() {
  const modes: ExtractionMode[] = ["BASELINE", "BASELINE_NORM", "HYBRID"];

  console.log("=========================================================================");
  console.log("2. EVALUASI KOMPARATIF EKSTRAKSI (BASELINE vs BASELINE_NORM vs HYBRID)");
  console.log("=========================================================================");

  const stats: Record<
    ExtractionMode,
    {
      totalFields: number;
      matchedFields: number;
      cleanTotal: number;
      cleanMatch: number;
      noisyTotal: number;
      noisyMatch: number;
      byDoc: Record<DocumentType, { total: number; matched: number }>;
    }
  > = {
    BASELINE: {
      totalFields: 0,
      matchedFields: 0,
      cleanTotal: 0,
      cleanMatch: 0,
      noisyTotal: 0,
      noisyMatch: 0,
      byDoc: { KTP: { total: 0, matched: 0 }, SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 } },
    },
    BASELINE_NORM: {
      totalFields: 0,
      matchedFields: 0,
      cleanTotal: 0,
      cleanMatch: 0,
      noisyTotal: 0,
      noisyMatch: 0,
      byDoc: { KTP: { total: 0, matched: 0 }, SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 } },
    },
    HYBRID: {
      totalFields: 0,
      matchedFields: 0,
      cleanTotal: 0,
      cleanMatch: 0,
      noisyTotal: 0,
      noisyMatch: 0,
      byDoc: { KTP: { total: 0, matched: 0 }, SIM: { total: 0, matched: 0 }, STNK: { total: 0, matched: 0 } },
    },
  };

  for (const mode of modes) {
    for (const item of BENCHMARK_CASES) {
      const result = extractDocumentInformation(
        item.rawText,
        item.label,
        mode
      ) as unknown as Record<string, unknown>;

      for (const [field, expectedVal] of Object.entries(item.expected)) {
        const isMatch =
          normalizeCompareValue(result[field]) ===
          normalizeCompareValue(expectedVal);

        const bucket = stats[mode];
        bucket.totalFields += 1;
        bucket.byDoc[item.label].total += 1;
        if (item.condition === "CLEAN") {
          bucket.cleanTotal += 1;
          if (isMatch) bucket.cleanMatch += 1;
        } else {
          bucket.noisyTotal += 1;
          if (isMatch) bucket.noisyMatch += 1;
        }
        if (isMatch) {
          bucket.matchedFields += 1;
          bucket.byDoc[item.label].matched += 1;
        } else if (mode === "HYBRID") {
          console.warn(
            `[HYBRID MISS] ${item.id}.${field}: expected="${expectedVal}", got="${result[field]}"`
          );
        }
      }
    }
  }

  console.log(
    "\nMode Metode   | Total Exact-Match | Teks Bersih   | Teks Berderau | KTP     | SIM     | STNK"
  );
  console.log(
    "--------------+-------------------+---------------+---------------+---------+---------+--------"
  );
  for (const mode of modes) {
    const s = stats[mode];
    const totalAcc = ((s.matchedFields / s.totalFields) * 100).toFixed(2);
    const cleanAcc = ((s.cleanMatch / s.cleanTotal) * 100).toFixed(2);
    const noisyAcc = ((s.noisyMatch / s.noisyTotal) * 100).toFixed(2);
    const ktpAcc = ((s.byDoc.KTP.matched / s.byDoc.KTP.total) * 100).toFixed(1);
    const simAcc = ((s.byDoc.SIM.matched / s.byDoc.SIM.total) * 100).toFixed(1);
    const stnkAcc = ((s.byDoc.STNK.matched / s.byDoc.STNK.total) * 100).toFixed(1);

    console.log(
      `${mode.padEnd(13)} | ${`${s.matchedFields}/${s.totalFields} (${totalAcc}%)`.padEnd(
        17
      )} | ${`${s.cleanMatch}/${s.cleanTotal} (${cleanAcc}%)`.padEnd(
        13
      )} | ${`${s.noisyMatch}/${s.noisyTotal} (${noisyAcc}%)`.padEnd(
        13
      )} | ${`${ktpAcc}%`.padEnd(7)} | ${`${simAcc}%`.padEnd(7)} | ${stnkAcc}%`
    );
  }
  console.log("");
}

evaluateClassification();
evaluateExtractionModes();
