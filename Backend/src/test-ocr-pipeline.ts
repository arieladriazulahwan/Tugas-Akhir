import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { recognizeDocumentText } from "./services/ocr.service";
import {
  classifyDocumentText,
  detectLifetimeDocument,
} from "./services/classification.service";
import { extractDocumentInformation } from "./services/information-extraction.service";

async function createSyntheticSimImage(outPath: string) {
  const svg = `
    <svg width="1000" height="600" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#f8fafc"/>
      <rect x="20" y="20" width="960" height="560" rx="24" fill="#ffffff" stroke="#cbd5e1" stroke-width="4"/>
      <text x="56" y="84" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#0f172a">KEPOLISIAN NEGARA REPUBLIK INDONESIA</text>
      <text x="56" y="132" font-family="Arial, sans-serif" font-size="32" font-weight="bold" fill="#1d4ed8">SURAT IZIN MENGEMUDI C</text>
      <text x="56" y="192" font-family="Courier New, monospace" font-size="32" font-weight="bold" fill="#0f172a">3242-7707-000031</text>
      <text x="56" y="254" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">1. SANDRA ZULVIKAR SYAM</text>
      <text x="56" y="308" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">2. PALU, 01-07-1977</text>
      <text x="56" y="362" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">3. O - PRIA</text>
      <text x="56" y="416" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">4. JL SAM RATULANGI NO 42 PALU</text>
      <text x="56" y="470" font-family="Arial, sans-serif" font-size="26" fill="#0f172a">PEGAWAI NEGERI</text>
      <text x="56" y="532" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#0f172a">Berlaku s/d 16-06-2028</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function createSyntheticPbbImage(outPath: string) {
  const svg = `
    <svg width="1000" height="650" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#fffbeb"/>
      <rect x="20" y="20" width="960" height="610" rx="16" fill="#ffffff" stroke="#d97706" stroke-width="3"/>
      <text x="56" y="80" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a">SURAT PEMBERITAHUAN PAJAK TERHUTANG</text>
      <text x="56" y="122" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#b45309">PAJAK BUMI DAN BANGUNAN TAHUN PAJAK 2026</text>
      <text x="56" y="190" font-family="Courier New, monospace" font-size="26" font-weight="bold" fill="#0f172a">NOP : 72.71.010.001.001-0123.0</text>
      <text x="56" y="250" font-family="Arial, sans-serif" font-size="24" fill="#0f172a">NAMA WAJIB PAJAK : BUDI SANTOSO</text>
      <text x="56" y="305" font-family="Arial, sans-serif" font-size="24" fill="#0f172a">LETAK OBJEK PAJAK : JL. MOH YAMIN NO. 15 PALU</text>
      <text x="56" y="365" font-family="Arial, sans-serif" font-size="24" fill="#0f172a">PBB YANG HARUS DIBAYAR : Rp 245.000</text>
      <text x="56" y="430" font-family="Arial, sans-serif" font-size="22" fill="#475569">DITETAPKAN TANGGAL : 10-02-2026</text>
      <text x="56" y="510" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#b91c1c">TANGGAL JATUH TEMPO : 30-09-2026</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function createSyntheticKtpImage(outPath: string) {
  const svg = `
    <svg width="1000" height="600" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#e0f2fe"/>
      <text x="300" y="65" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#0f172a">PROVINSI SULAWESI TENGAH</text>
      <text x="350" y="105" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#0f172a">KOTA PALU</text>
      <text x="56" y="165" font-family="Courier New, monospace" font-size="26" font-weight="bold" fill="#0f172a">NIK : 7271010107770001</text>
      <text x="56" y="220" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">Nama : ARIEL ADRIAZUL</text>
      <text x="56" y="275" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">Status Perkawinan : BELUM KAWIN</text>
      <text x="56" y="330" font-family="Arial, sans-serif" font-size="22" fill="#0f172a">Kewarganegaraan : WNI</text>
      <text x="56" y="385" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#0f172a">Berlaku Hingga : SEUMUR HIDUP</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function runOcrPipelineTest() {
  console.log("===============================================================");
  console.log("UJI INTEGRASI PIPELINE OCR (SHARP 30PX PADDING -> MULTI-PSM -> HIE)");
  console.log("===============================================================\n");

  const tempDir = path.resolve("uploads");
  await fs.mkdir(tempDir, { recursive: true });
  const simPath = path.join(tempDir, `synthetic-sim-${Date.now()}.png`);
  const pbbPath = path.join(tempDir, `synthetic-pbb-${Date.now()}.png`);
  const ktpPath = path.join(tempDir, `synthetic-ktp-${Date.now()}.png`);

  try {
    // 1. Test SIM
    await createSyntheticSimImage(simPath);
    const simRaw = await recognizeDocumentText(simPath, "AUTO");
    const simCls = classifyDocumentText(simRaw);
    assert.strictEqual(simCls.predicted_type, "SIM");
    const simExt = extractDocumentInformation(simRaw, "SIM", "HYBRID");
    if (simExt.documentType === "SIM") {
      assert.strictEqual(simExt.licenseNumber, "3242-7707-000031");
      assert.strictEqual(simExt.expiryDate, "2028-06-16");
    }
    console.log("✅ [1] Pipeline Sharp (padding 30px) + Tesseract + HIE SIM Lulus!");

    // 2. Test SPPT PBB
    await createSyntheticPbbImage(pbbPath);
    const pbbRaw = await recognizeDocumentText(pbbPath, "AUTO");
    const pbbCls = classifyDocumentText(pbbRaw);
    assert.strictEqual(pbbCls.predicted_type, "PBB");
    const pbbExt = extractDocumentInformation(pbbRaw, "PBB", "HYBRID");
    if (pbbExt.documentType === "PBB") {
      assert.strictEqual(pbbExt.nop, "72.71.010.001.001-0123.0");
      assert.strictEqual(pbbExt.issueDate, "2026-02-10");
      assert.strictEqual(pbbExt.expiryDate, "2026-09-30");
    }
    console.log("✅ [2] Pipeline Sharp + Tesseract + HIE SPPT PBB Lulus!");

    // 3. Test KTP-el Seumur Hidup Rejection
    await createSyntheticKtpImage(ktpPath);
    const ktpRaw = await recognizeDocumentText(ktpPath, "AUTO");
    const ktpDetect = detectLifetimeDocument(ktpRaw);
    assert.strictEqual(ktpDetect.is_lifetime_document, true, "KTP-el wajib dikenali sebagai dokumen seumur hidup");
    console.log("✅ [3] Deteksi & Penolakan KTP-el Seumur Hidup Lulus!");
  } finally {
    await Promise.all([
      fs.unlink(simPath).catch(() => undefined),
      fs.unlink(pbbPath).catch(() => undefined),
      fs.unlink(ktpPath).catch(() => undefined),
    ]);
  }
}

runOcrPipelineTest().catch((err) => {
  console.error("❌ Uji OCR Pipeline gagal:", err);
  process.exit(1);
});
