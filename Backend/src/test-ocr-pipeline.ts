import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { recognizeDocumentText } from "./services/ocr.service";
import { classifyDocumentText } from "./services/classification.service";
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
      <text x="56" y="308" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">2. KENDARI, 01-07-1977</text>
      <text x="56" y="362" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">3. O - PRIA</text>
      <text x="56" y="416" font-family="Arial, sans-serif" font-size="28" fill="#0f172a">4. JL LAUTE NO 92 KENDARI</text>
      <text x="56" y="470" font-family="Arial, sans-serif" font-size="26" fill="#0f172a">PEGAWAI NEGERI</text>
      <text x="56" y="532" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#0f172a">Berlaku s/d 16-06-2028</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function runOcrPipelineTest() {
  console.log("===============================================================");
  console.log("UJI INTEGRASI PIPELINE OCR (SHARP -> TESSERACT -> KLASIFIKASI -> HIE)");
  console.log("===============================================================\n");

  const tempDir = path.resolve("uploads");
  await fs.mkdir(tempDir, { recursive: true });
  const testImgPath = path.join(tempDir, `synthetic-sim-${Date.now()}.png`);

  try {
    await createSyntheticSimImage(testImgPath);
    const rawText = await recognizeDocumentText(testImgPath, "AUTO");
    console.log("Teks Hasil Tesseract OCR:\n", rawText, "\n");

    assert.ok(rawText.length > 20, "Tesseract OCR wajib membaca teks dari citra uji");

    const classification = classifyDocumentText(rawText);
    console.log("Hasil Klasifikasi:", classification);
    assert.strictEqual(classification.predicted_type, "SIM", "Klasifikasi otomatis harus SIM");

    const extracted = extractDocumentInformation(
      rawText,
      classification.predicted_type,
      "HYBRID"
    );
    console.log("Hasil Ekstraksi HIE:", extracted);
    if (extracted.documentType === "SIM") {
      assert.strictEqual(extracted.licenseNumber, "3242-7707-000031");
      assert.strictEqual(extracted.expiryDate, "2028-06-16");
    }

    console.log("\n✅ Pipeline Sharp + Tesseract.js + Klasifikasi + HIE Lulus 100%!");
  } finally {
    await fs.unlink(testImgPath).catch(() => undefined);
  }
}

runOcrPipelineTest().catch((err) => {
  console.error("❌ Uji OCR Pipeline gagal:", err);
  process.exit(1);
});
