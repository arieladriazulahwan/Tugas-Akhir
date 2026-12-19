import assert from "node:assert";
import { classifyDocumentText } from "./services/classification.service";
import {
  extractDocumentInformation,
  extractKtpInformation,
  extractSimInformation,
  extractStnkInformation,
  levenshteinDistance,
  calculateStringSimilarity,
} from "./services/information-extraction.service";
import { generateDocumentReminderSchedules } from "./services/reminder.service";

console.log("===============================================================");
console.log("PENGUJIAN KLASIFIKASI, EKSTRAKSI HIBRIDA (HYBRID vs BASELINE),");
console.log("DAN EVENT REMINDER PADA 3 DOKUMEN RESMI (KTP-el, SIM, STNK)");
console.log("===============================================================\n");

// ===============================================================
// 0. UJI ALGORITMA LEVENSHTEIN DISTANCE & SIMILARITY (BAB II)
// ===============================================================
console.log("--- [0] MENGUJI LEVENSHTEIN DISTANCE & SIMILARITY (PERSAMAAN 2.2 & 2.3) ---");
assert.strictEqual(levenshteinDistance("BERLAKU", "8ERLAKU"), 1);
assert.strictEqual(
  calculateStringSimilarity("BERLAKU HINGGA", "8ERLAKU HING6A"),
  Math.round((1 - 2 / 14) * 1000) / 1000
);
assert.ok(
  calculateStringSimilarity("NOMOR REGISTRASI", "N0M0R REGISTRASI") >= 0.75,
  "Similarity untuk label 'N0M0R REGISTRASI' harus >= 0.75"
);
console.log(
  `Similarity("BERLAKU HINGGA", "8ERLAKU HING6A") = ${calculateStringSimilarity(
    "BERLAKU HINGGA",
    "8ERLAKU HING6A"
  )} (>= 0.75)`
);
console.log(
  `Similarity("NOMOR REGISTRASI", "N0M0R REGISTRASI") = ${calculateStringSimilarity(
    "NOMOR REGISTRASI",
    "N0M0R REGISTRASI"
  )} (>= 0.75)`
);
console.log("✅ Algoritma Levenshtein Distance & Similarity Valid!\n");

// ===============================================================
// 1. SAMPEL TEKS OCR BERSIH (KTP-el, SIM, STNK)
// ===============================================================
const sampleKtpText = `
PROVINSI SULAWESI TENGGARA
KOTA KENDARI
NIK : 7471010107770001
Nama : SANDRA ZULVIKAR SYAM
Tempat/Tgl Lahir : KENDARI, 01-07-1977
Jenis Kelamin : LAKI-LAKI      Gol. Darah : O
Alamat : JL. LAUTE NO. 92
    RT/RW : 002/001
    Kel/Desa : MANDONGA
    Kecamatan : MANDONGA
Agama : ISLAM
Status Perkawinan : KAWIN
Pekerjaan : PEGAWAI NEGERI SIPIL
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`;

const sampleSimText = `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI
DRIVING LICENSE
SURAT IZIN MENGEMUDI C
3242-7707-000031
1. SANDRA ZULVIKAR SYAM
2. KENDARI, 01-07-1977
3. O - PRIA
4. JL LAUTE NO. 92
   MANDONGA
   KENDARI
5. PEGAWAI NEGERI
6. SULTRA
Berlaku s/d 16-06-2028
`;

const sampleStnkText = `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DT 4589 XY
NAMA PEMILIK : SANDRA ZULVIKAR SYAM
ALAMAT : JL LAUTE NO 92 MANDONGA KENDARI
MERK / TYPE : HONDA / VARIO 160 CBS
JENIS / MODEL : SEPEDA MOTOR / SOLO
TAHUN PEMBUATAN : 2024
ISI SILINDER : 160 CC
NOMOR RANGKA : MH1KF0112RK123456
NOMOR MESIN : KF01E1123456
WARNA : HITAM DOFF
WARNA TNKB : PUTIH
JATUH TEMPO PAJAK : 20-08-2026
BERLAKU SAMPAI : 20-08-2029
`;

// --- 1A. UJI KTP-el ---
console.log("--- [1] MENGUJI DOKUMEN KTP-el ---");
const ktpClass = classifyDocumentText(sampleKtpText);
console.log("Klasifikasi KTP:", ktpClass);
assert.strictEqual(ktpClass.predicted_type, "KTP", "Harus terklasifikasi sebagai KTP");
assert.ok(ktpClass.confidence_score >= 0.7, "Confidence score KTP harus >= 0.70");

const ktpData = extractDocumentInformation(sampleKtpText, ktpClass.predicted_type, "HYBRID");
console.log("Hasil Ekstraksi KTP:", ktpData);
if (ktpData.documentType === "KTP") {
  assert.strictEqual(ktpData.nik, "7471010107770001");
  assert.strictEqual(ktpData.fullName, "SANDRA ZULVIKAR SYAM");
  assert.strictEqual(ktpData.placeOfBirth, "KENDARI");
  assert.strictEqual(ktpData.dateOfBirth, "1977-07-01");
  assert.strictEqual(ktpData.gender, "Laki-laki");
  assert.strictEqual(ktpData.expiryDate, null);
  assert.strictEqual(ktpData.validUntilNote, "SEUMUR HIDUP");
}
console.log("✅ KTP-el Lulus Uji!\n");

// --- 1B. UJI SIM ---
console.log("--- [2] MENGUJI DOKUMEN SIM ---");
const simClass = classifyDocumentText(sampleSimText);
console.log("Klasifikasi SIM:", simClass);
assert.strictEqual(simClass.predicted_type, "SIM", "Harus terklasifikasi sebagai SIM");
assert.ok(simClass.confidence_score >= 0.7, "Confidence score SIM harus >= 0.70");

const simData = extractDocumentInformation(sampleSimText, simClass.predicted_type, "HYBRID");
console.log("Hasil Ekstraksi SIM:", simData);
if (simData.documentType === "SIM") {
  assert.strictEqual(simData.licenseClass, "C");
  assert.strictEqual(simData.licenseNumber, "3242-7707-000031");
  assert.strictEqual(simData.fullName, "SANDRA ZULVIKAR SYAM");
  assert.strictEqual(simData.placeOfBirth, "KENDARI");
  assert.strictEqual(simData.dateOfBirth, "1977-07-01");
  assert.strictEqual(simData.gender, "Laki-laki");
  assert.strictEqual(simData.expiryDate, "2028-06-16");
}
console.log("✅ SIM Lulus Uji!\n");

// --- 1C. UJI STNK ---
console.log("--- [3] MENGUJI DOKUMEN STNK ---");
const stnkClass = classifyDocumentText(sampleStnkText);
console.log("Klasifikasi STNK:", stnkClass);
assert.strictEqual(stnkClass.predicted_type, "STNK", "Harus terklasifikasi sebagai STNK");
assert.ok(stnkClass.confidence_score >= 0.7, "Confidence score STNK harus >= 0.70");

const stnkData = extractDocumentInformation(sampleStnkText, stnkClass.predicted_type, "HYBRID");
console.log("Hasil Ekstraksi STNK:", stnkData);
if (stnkData.documentType === "STNK") {
  assert.strictEqual(stnkData.plateNumber, "DT 4589 XY");
  assert.strictEqual(stnkData.ownerName, "SANDRA ZULVIKAR SYAM");
  assert.strictEqual(stnkData.brandType, "HONDA / VARIO 160 CBS");
  assert.strictEqual(stnkData.manufactureYear, "2024");
  assert.strictEqual(stnkData.frameNumber, "MH1KF0112RK123456");
  assert.strictEqual(stnkData.engineNumber, "KF01E1123456");
  assert.strictEqual(stnkData.annualDueDate, "2026-08-20");
  assert.strictEqual(stnkData.expiryDate, "2029-08-20");
}
console.log("✅ STNK Lulus Uji!\n");

// ===============================================================
// 2. UJI KOMPARATIF BAB III/IV: HYBRID vs BASELINE PADA TEKS OCR BERDERAU (NOISY)
// ===============================================================
console.log("--- [4] UJI KOMPARATIF: HYBRID (REGEX + LEVENSHTEIN) vs BASELINE (REGEX MURNI) ---");

// Sampel KTP dengan label & karakter berderau hasil salah baca OCR
const noisyKtpText = `
PROVINSI SULAWESI TENGGARA
KOTA KENDARI
N1K : 7471O1O1O777OOO1
N4ma : SANDRA ZULVIKAR SYAM
Tempat/T6l Lah1r : KENDARI, O1-O7-1977
Jen1s Kelam1n : LAKI-LAKI
Al4mat : JL. LAUTE NO. 92
Status Perkaw1nan : KAWIN
Pekerj4an : PEGAWAI NEGERI SIPIL
`;

const ktpBaseline = extractKtpInformation(noisyKtpText, "BASELINE");
const ktpHybrid = extractKtpInformation(noisyKtpText, "HYBRID");
console.log("KTP Noisy [BASELINE]:", {
  nik: ktpBaseline.nik,
  fullName: ktpBaseline.fullName,
  dateOfBirth: ktpBaseline.dateOfBirth,
  address: ktpBaseline.address,
});
console.log("KTP Noisy [HYBRID]  :", {
  nik: ktpHybrid.nik,
  fullName: ktpHybrid.fullName,
  dateOfBirth: ktpHybrid.dateOfBirth,
  address: ktpHybrid.address,
});

assert.strictEqual(ktpBaseline.nik, null, "Baseline gagal pada NIK berderau");
assert.strictEqual(ktpBaseline.fullName, null, "Baseline gagal pada label 'N4ma'");
assert.strictEqual(ktpHybrid.nik, "7471010107770001", "Hybrid berhasil mengekstrak NIK");
assert.strictEqual(ktpHybrid.fullName, "SANDRA ZULVIKAR SYAM", "Hybrid berhasil mengekstrak Nama via Levenshtein");
assert.strictEqual(ktpHybrid.dateOfBirth, "1977-07-01", "Hybrid berhasil mengekstrak Tanggal Lahir");
assert.strictEqual(ktpHybrid.address, "JL. LAUTE NO. 92", "Hybrid berhasil mengekstrak Alamat");

// Sampel SIM dengan label & digit berderau
const noisySimText = `
SURAT IZIN MENGEMUDI C
3242-77O7-OOOO31
N4MA : SANDRA ZULVIKAR SYAM
TEMPAT/T6L LAHIR : KENDARI, O1-O7-1977
8ERLAKU HING6A : 16-O6-2O28
`;

const simBaseline = extractSimInformation(noisySimText, "BASELINE");
const simHybrid = extractSimInformation(noisySimText, "HYBRID");
console.log("SIM Noisy [BASELINE]:", {
  licenseNumber: simBaseline.licenseNumber,
  fullName: simBaseline.fullName,
  expiryDate: simBaseline.expiryDate,
});
console.log("SIM Noisy [HYBRID]  :", {
  licenseNumber: simHybrid.licenseNumber,
  fullName: simHybrid.fullName,
  expiryDate: simHybrid.expiryDate,
});

assert.strictEqual(simBaseline.licenseNumber, null, "Baseline gagal pada nomor SIM berderau");
assert.strictEqual(simBaseline.expiryDate, null, "Baseline gagal pada label '8ERLAKU HING6A'");
assert.strictEqual(simHybrid.licenseNumber, "3242-7707-000031", "Hybrid berhasil pada nomor SIM");
assert.strictEqual(simHybrid.fullName, "SANDRA ZULVIKAR SYAM", "Hybrid berhasil pada Nama SIM");
assert.strictEqual(simHybrid.expiryDate, "2028-06-16", "Hybrid berhasil pada Masa Berlaku SIM");

// Sampel STNK dengan label berderau
const noisyStnkText = `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
N0M0R REGISTRAS1 : DT 4589 XY
NAMA PEM1L1K : SANDRA ZULVIKAR SYAM
JATUH TEMP0 PAJAK : 20-08-2026
8ERLAKU SAMPA1 : 20-08-2029
`;

const stnkBaseline = extractStnkInformation(noisyStnkText, "BASELINE");
const stnkHybrid = extractStnkInformation(noisyStnkText, "HYBRID");
console.log("STNK Noisy [BASELINE]:", {
  plateNumber: stnkBaseline.plateNumber,
  ownerName: stnkBaseline.ownerName,
  annualDueDate: stnkBaseline.annualDueDate,
  expiryDate: stnkBaseline.expiryDate,
});
console.log("STNK Noisy [HYBRID]  :", {
  plateNumber: stnkHybrid.plateNumber,
  ownerName: stnkHybrid.ownerName,
  annualDueDate: stnkHybrid.annualDueDate,
  expiryDate: stnkHybrid.expiryDate,
});

assert.strictEqual(stnkBaseline.ownerName, null, "Baseline gagal pada label 'NAMA PEM1L1K'");
assert.strictEqual(stnkBaseline.expiryDate, null, "Baseline gagal pada label '8ERLAKU SAMPA1'");
assert.strictEqual(stnkHybrid.plateNumber, "DT 4589 XY", "Hybrid berhasil pada Nomor Registrasi STNK");
assert.strictEqual(stnkHybrid.ownerName, "SANDRA ZULVIKAR SYAM", "Hybrid berhasil pada Nama Pemilik STNK");
assert.strictEqual(stnkHybrid.annualDueDate, "2026-08-20", "Hybrid berhasil pada Pajak Tahunan PKB STNK");
assert.strictEqual(stnkHybrid.expiryDate, "2029-08-20", "Hybrid berhasil pada Berlaku Sampai 5 Tahunan STNK");
console.log("✅ Uji Komparatif HYBRID vs BASELINE Lulus 100%!\n");

// ===============================================================
// 3. UJI JADWAL PENGINGAT SIKLUS PENUH (REMINDER SERVICE)
// ===============================================================
console.log("--- [5] UJI PENJADWALAN PENGINGAT (KTP, SIM, STNK SIKLUS GANDA) ---");
const ktpReminders = generateDocumentReminderSchedules(null, { documentType: "KTP" });
assert.strictEqual(ktpReminders.length, 0, "KTP-el (Seumur Hidup) harus menghasilkan 0 pengingat");

const simReminders = generateDocumentReminderSchedules("2028-06-16", { documentType: "SIM" });
assert.ok(simReminders.some((r) => r.type === "BEFORE_EXPIRY"), "SIM harus memiliki pengingat BEFORE_EXPIRY");
assert.ok(simReminders.some((r) => r.type === "ON_EXPIRY"), "SIM harus memiliki pengingat ON_EXPIRY (H-0)");
assert.ok(simReminders.some((r) => r.type === "AFTER_EXPIRY"), "SIM harus memiliki pengingat AFTER_EXPIRY (H+)");

const stnkReminders = generateDocumentReminderSchedules("2029-08-20", {
  documentType: "STNK",
  annualDueDate: "2027-08-20",
});
assert.ok(stnkReminders.some((r) => r.type === "ANNUAL_DUE"), "STNK harus memiliki pengingat ANNUAL_DUE (PKB 1 Tahunan)");
assert.ok(stnkReminders.some((r) => r.type === "BEFORE_EXPIRY"), "STNK harus memiliki pengingat BEFORE_EXPIRY (Plat 5 Tahunan)");
console.log(
  `Jumlah jadwal dihasilkan -> KTP: ${ktpReminders.length}, SIM: ${simReminders.length}, STNK (Siklus Ganda): ${stnkReminders.length}`
);
console.log("✅ Penjadwalan Event Reminder Lulus 100%!\n");

console.log("🎉 SELURUH PENGUJIAN BERHASIL 100%!");
