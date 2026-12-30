import assert from "node:assert";
import {
  classifyDateRoles,
  classifyDocumentText,
  detectLifetimeDocument,
} from "./services/classification.service";
import {
  calculateDualMetricSimilarity,
  calculatePartialSubstringSimilarity,
  calculateStringSimilarity,
  extractDocumentInformation,
  extractPbbInformation,
  extractSimInformation,
  extractStnkInformation,
  levenshteinDistance,
  redactSensitiveRawText,
} from "./services/information-extraction.service";
import {
  ACTIVE_REMINDER_WINDOW_DAYS,
  generateDocumentReminderSchedules,
} from "./services/reminder.service";

console.log("===============================================================");
console.log("PENGUJIAN KLASIFIKASI, DUAL-METRIC HIE (HYBRID vs BASELINE),");
console.log("PENOLAKAN KTP SEUMUR HIDUP & EVENT REMINDER (SIM, STNK, PBB)");
console.log("===============================================================\n");

// ===============================================================
// 0. UJI DUAL-METRIC LEVENSHTEIN & PARTIAL SUBSTRING ALIGNMENT
// ===============================================================
console.log("--- [0] MENGUJI PERSAMAAN (2), (3), & (4) DUAL-METRIC SIMILARITY ---");
assert.strictEqual(levenshteinDistance("BERLAKU", "8ERLAKU"), 1);
assert.strictEqual(
  calculateStringSimilarity("BERLAKU HINGGA", "8ERLAKU HING6A"),
  Math.round((1 - 2 / 14) * 1000) / 1000
);
const partialTruncated = calculatePartialSubstringSimilarity(
  "TUH TEMP0",
  "JATUH TEMPO PEMBAYARAN"
);
const dualTruncated = calculateDualMetricSimilarity(
  "TUH TEMP0",
  "JATUH TEMPO PEMBAYARAN"
);
assert.ok(partialTruncated >= 0.75, "Partial alignment wajib >= 0.75 pada label terpotong");
assert.ok(dualTruncated >= 0.75, "Dual-Metric similarity wajib >= 0.75");
console.log(`Similarity_global("BERLAKU HINGGA", "8ERLAKU HING6A") = ${calculateStringSimilarity("BERLAKU HINGGA", "8ERLAKU HING6A")}`);
console.log(`Similarity_partial("TUH TEMP0", "JATUH TEMPO PEMBAYARAN") = ${partialTruncated}`);
console.log(`Similarity_dual("TUH TEMP0", "JATUH TEMPO PEMBAYARAN") = ${dualTruncated} (>= 0.75)`);
console.log("✅ Algoritma Dual-Metric Levenshtein & Partial Alignment Valid!\n");

// ===============================================================
// 1. UJI DETEKSI & PENOLAKAN RAMAH KTP-el (SEUMUR HIDUP)
// ===============================================================
console.log("--- [1] MENGUJI PENOLAKAN DOKUMEN SEUMUR HIDUP (KTP-el) ---");
const sampleKtpText = `
PROVINSI SULAWESI TENGGARA
KOTA PALU
NIK : 7271010107770001
Nama : ARIEL ADRIAZUL
Tempat/Tgl Lahir : PALU, 01-07-1977
Jenis Kelamin : LAKI-LAKI      Gol. Darah : O
Alamat : JL. SOEKARNO HATTA NO. 10
Status Perkawinan : KAWIN
Kewarganegaraan : WNI
Berlaku Hingga : SEUMUR HIDUP
`;
const lifetimeCheck = detectLifetimeDocument(sampleKtpText);
assert.strictEqual(lifetimeCheck.is_lifetime_document, true, "KTP-el wajib terdeteksi seumur hidup");
assert.strictEqual(lifetimeCheck.detected_type, "KTP_SEUMUR_HIDUP");
assert.ok(lifetimeCheck.message && lifetimeCheck.message.includes("seumur hidup"));
const maskedKtp = redactSensitiveRawText(sampleKtpText);
assert.ok(!maskedKtp.includes("7271010107770001"), "NIK 16 digit wajib disamarkan (PII masking)");
console.log("Deteksi KTP:", lifetimeCheck.detected_type, "| Markers:", lifetimeCheck.matched_markers);
console.log("✅ Penolakan KTP-el Seumur Hidup & PII Masking Lulus!\n");

// ===============================================================
// 2. UJI 3 DOKUMEN SASARAN BERSIH (SIM, STNK, SPPT PBB)
// ===============================================================
const sampleSimText = `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT IZIN MENGEMUDI C
DRIVING LICENSE
3242-7707-000031
1. SANDRA ZULVIKAR SYAM
2. PALU, 01-07-1977
3. O - PRIA
4. JL. SAM RATULANGI NO. 42 PALU
5. PEGAWAI NEGERI
6. SULAWESI TENGAH
Berlaku s/d 16-06-2028
`;

const sampleStnkText = `
KEPOLISIAN NEGARA REPUBLIK INDONESIA
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DN 4589 XY
NAMA PEMILIK : SANDRA ZULVIKAR SYAM
ALAMAT : JL. SAM RATULANGI NO. 42 PALU
MERK / TYPE : HONDA / VARIO 160 CBS
JENIS / MODEL : SEPEDA MOTOR / SOLO
TAHUN PEMBUATAN : 2024
ISI SILINDER : 160 CC
NOMOR RANGKA : MH1KF0112RK123456
NOMOR MESIN : KF01E1123456
WARNA : HITAM DOFF
JATUH TEMPO PAJAK : 20-08-2027
BERLAKU SAMPAI : 20-08-2029
`;

const samplePbbText = `
PEMERINTAH KOTA PALU
BADAN PENDAPATAN DAERAH
SURAT PEMBERITAHUAN PAJAK TERHUTANG
PAJAK BUMI DAN BANGUNAN TAHUN PAJAK 2026
NOP : 72.71.010.001.001-0123.0
LETAK OBJEK PAJAK : JL. MOH. YAMIN NO. 15 PALU
NAMA WAJIB PAJAK : BUDI SANTOSO
PBB YANG HARUS DIBAYAR : Rp 245.000
DITETAPKAN TANGGAL : 10-02-2026
TANGGAL JATUH TEMPO : 30-09-2026
`;

console.log("--- [2] MENGUJI DOKUMEN SIM ---");
const simClass = classifyDocumentText(sampleSimText);
assert.strictEqual(simClass.predicted_type, "SIM");
assert.ok(simClass.confidence_score >= 0.7);
const simData = extractDocumentInformation(sampleSimText, "SIM", "HYBRID");
if (simData.documentType === "SIM") {
  assert.strictEqual(simData.licenseClass, "C");
  assert.strictEqual(simData.licenseNumber, "3242-7707-000031");
  assert.strictEqual(simData.fullName, "SANDRA ZULVIKAR SYAM");
  assert.strictEqual(simData.dateOfBirth, "1977-07-01");
  assert.strictEqual(simData.expiryDate, "2028-06-16");
}
// Uji SIM modern tanpa label "Berlaku s/d" pada baris tanggal pojok kanan bawah
const modernBareSimText = `
INDONESIA
SURAT IZIN MENGEMUDI
DRIVING LICENSE
3242-7707-000031
2. KENDARI, 01-07-1977
1. SANDRA ZULVIKAR SYAM
3. A-PRIA
4. JL LAUTE II NO. 92
PEGAWAI NEGERI
SULTRA
16.06.2028
`;
const modernSimCls = classifyDocumentText(modernBareSimText);
assert.strictEqual(modernSimCls.predicted_type, "SIM");
const modernSimRoles = classifyDateRoles(modernBareSimText, "SIM");
assert.strictEqual(modernSimRoles.best_by_role.FIVE_YEAR_EXPIRY?.iso_date, "2028-06-16");
assert.ok(modernSimRoles.overall_confidence >= 0.7, "SIM modern tanpa label berlaku harus tetap percaya diri >= 0.70");
assert.strictEqual(modernSimRoles.needs_manual_selection, false);
console.log("✅ SIM Lulus!\n");

console.log("--- [3] MENGUJI DOKUMEN STNK SIKLUS GANDA & PENURUNAN PKB ---");
const stnkClass = classifyDocumentText(sampleStnkText);
assert.strictEqual(stnkClass.predicted_type, "STNK");
const stnkData = extractDocumentInformation(sampleStnkText, "STNK", "HYBRID");
if (stnkData.documentType === "STNK") {
  assert.strictEqual(stnkData.plateNumber, "DN 4589 XY");
  assert.strictEqual(stnkData.ownerName, "SANDRA ZULVIKAR SYAM");
  assert.strictEqual(stnkData.annualDueDate, "2027-08-20");
  assert.strictEqual(stnkData.expiryDate, "2029-08-20");
}
// Uji penurunan otomatis PKB ketika hanya lembar 5 tahunan STNK yang dipindai
const stnk5Only = `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
NOMOR REGISTRASI : DN 1234 AB
NAMA PEMILIK : AHMAD FAUZI
BERLAKU SAMPAI : 15-11-2029
`;
const stnkDerived = extractStnkInformation(stnk5Only, "HYBRID");
assert.strictEqual(stnkDerived.expiryDate, "2029-11-15");
assert.ok(stnkDerived.annualDueDate && stnkDerived.annualDueDate.endsWith("-11-15"));
console.log("✅ STNK Siklus Ganda & Penurunan PKB Lulus!\n");

console.log("--- [4] MENGUJI DOKUMEN SPPT PBB-P2 & PEMILAHAN 4 PERAN TANGGAL ---");
const pbbClass = classifyDocumentText(samplePbbText);
assert.strictEqual(pbbClass.predicted_type, "PBB");
const pbbRoles = classifyDateRoles(samplePbbText, "PBB");
assert.strictEqual(pbbRoles.best_by_role.NON_EXPIRY_DATE?.iso_date, "2026-02-10");
assert.strictEqual(pbbRoles.best_by_role.PBB_ANNUAL_DUE?.iso_date, "2026-09-30");
const pbbData = extractDocumentInformation(samplePbbText, "PBB", "HYBRID");
if (pbbData.documentType === "PBB") {
  assert.strictEqual(pbbData.nop, "72.71.010.001.001-0123.0");
  assert.strictEqual(pbbData.taxYear, "2026");
  assert.strictEqual(pbbData.taxpayerName, "BUDI SANTOSO");
  assert.strictEqual(pbbData.issueDate, "2026-02-10");
  assert.strictEqual(pbbData.expiryDate, "2026-09-30");
}
const maskedPbb = redactSensitiveRawText(samplePbbText);
assert.ok(!maskedPbb.includes("72.71.010.001.001-0123.0"), "NOP 18 digit wajib disamarkan (PII masking)");
console.log("✅ SPPT PBB-P2 & Klasifikasi Peran Tanggal Lulus!\n");

// ===============================================================
// 3. UJI STUDI ABLASI NOISY & PINDAH BARIS (BASELINE vs HYBRID)
// ===============================================================
console.log("--- [5] UJI KETAHANAN NOISY & PINDAH BARIS (BASELINE vs HYBRID) ---");
const noisySimText = `
SURAT IZIN MENGEMUDI C
3242-77O7-OOOO31
N4MA : SANDRA ZULVIKAR SYAM
TEMPAT/T6L LAHIR : PALU, O1-O7-1977
RLAKU HINGGA :
16-O6-2O28
`;
const simBase = extractSimInformation(noisySimText, "BASELINE");
const simHyb = extractSimInformation(noisySimText, "HYBRID");
assert.strictEqual(simBase.expiryDate, null, "Baseline gagal pada label terpotong & pindah baris");
assert.strictEqual(simHyb.licenseNumber, "3242-7707-000031");
assert.strictEqual(simHyb.expiryDate, "2028-06-16");

const noisyStnkText = `
SURAT TANDA NOMOR KENDARAAN BERMOTOR
N0M0R REGISTRAS1 : DN 4589 XY
NAMA PEM1L1K : SANDRA ZULVIKAR SYAM
TUH TEMP0 PAJAK : 20-O8-2027
8ERLAKU SAMPA1 :
20-O8-2029
`;
const stnkBase = extractStnkInformation(noisyStnkText, "BASELINE");
const stnkHyb = extractStnkInformation(noisyStnkText, "HYBRID");
assert.strictEqual(stnkBase.ownerName, null);
assert.strictEqual(stnkHyb.ownerName, "SANDRA ZULVIKAR SYAM");
assert.strictEqual(stnkHyb.annualDueDate, "2027-08-20");
assert.strictEqual(stnkHyb.expiryDate, "2029-08-20");

const noisyPbbText = `
SPPT PBB TAHUN 2O26
N0P : 72.71.O1O.OO1.OO1-O123.O
N4MA WAJIB PAJAK : BUDI SANTOSO
DITETAPK4N TANGGAL : 10-O2-2026
JATUH TEMP0 PEMBAYAR4N :
3O-O9-2O26
`;
const pbbBase = extractPbbInformation(noisyPbbText, "BASELINE");
const pbbHyb = extractPbbInformation(noisyPbbText, "HYBRID");
assert.strictEqual(pbbBase.nop, null, "Baseline gagal pada NOP berderau");
assert.strictEqual(pbbBase.expiryDate, null, "Baseline gagal pada jatuh tempo berderau & pindah baris");
assert.strictEqual(pbbHyb.nop, "72.71.010.001.001-0123.0");
assert.strictEqual(pbbHyb.taxYear, "2026");
assert.strictEqual(pbbHyb.taxpayerName, "BUDI SANTOSO");
assert.strictEqual(pbbHyb.expiryDate, "2026-09-30");
console.log("✅ Ketahanan Label Terpotong, Derau Digit, & Pindah Baris Lulus 100%!\n");

// ===============================================================
// 4. UJI SIMULASI PERGESERAN TANGGAL EVENT REMINDER (<= 1 TAHUN)
// ===============================================================
console.log("--- [6] UJI SIMULASI EVENT REMINDER (H-30, H-14, H-7..H-1, H-0, H+1..H+7) ---");
const simRefDate = new Date("2026-08-01T00:00:00");
const pbbSchedules = generateDocumentReminderSchedules("2026-09-30", {
  documentType: "PBB",
  referenceDate: simRefDate,
  activeWindowDays: ACTIVE_REMINDER_WINDOW_DAYS,
});
assert.ok(pbbSchedules.some((s) => s.daysFromTarget === -30 && s.type === "BEFORE_EXPIRY"), "H-30 wajib terjadwal");
assert.ok(pbbSchedules.some((s) => s.daysFromTarget === -14 && s.type === "BEFORE_EXPIRY"), "H-14 wajib terjadwal");
for (let h = 1; h <= 7; h++) {
  assert.ok(pbbSchedules.some((s) => s.daysFromTarget === -h && s.type === "BEFORE_EXPIRY"), `H-${h} wajib terjadwal`);
}
assert.ok(pbbSchedules.some((s) => s.daysFromTarget === 0 && s.type === "ON_EXPIRY"), "Hari-H wajib terjadwal");
for (let h = 1; h <= 7; h++) {
  assert.ok(pbbSchedules.some((s) => s.daysFromTarget === h && s.type === "AFTER_EXPIRY"), `H+${h} wajib terjadwal`);
}

const stnkSchedules = generateDocumentReminderSchedules("2029-08-20", {
  documentType: "STNK",
  annualDueDate: "2026-09-20",
  referenceDate: simRefDate,
});
assert.ok(stnkSchedules.some((s) => s.type === "ANNUAL_DUE"), "STNK wajib menjadwalkan PKB ANNUAL_DUE");
assert.ok(stnkSchedules.some((s) => s.type === "BEFORE_EXPIRY"), "STNK wajib menjadwalkan 5Y BEFORE_EXPIRY");
assert.ok(stnkSchedules.some((s) => s.type === "ON_EXPIRY"));
assert.ok(stnkSchedules.some((s) => s.type === "AFTER_EXPIRY"));

console.log(`Jadwal aktif PBB (<= 365 hari): ${pbbSchedules.length} titik | STNK Siklus Ganda: ${stnkSchedules.length} titik`);
console.log("🎉 SELURUH PENGUJIAN UNIT & LOGIKA INTI LULUS 100%!");
