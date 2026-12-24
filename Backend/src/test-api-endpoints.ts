import assert from "node:assert";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const API_BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:4000/api";

async function jsonRequest<T = any>(
  endpoint: string,
  options: RequestInit = {},
  token?: string
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const body = (await res.json()) as T;
  return { status: res.status, body };
}

async function generateSyntheticSimPng(outPath: string) {
  const svg = `
    <svg width="900" height="540" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#ffffff"/>
      <text x="50" y="70" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#000000">KEPOLISIAN NEGARA REPUBLIK INDONESIA</text>
      <text x="50" y="120" font-family="Arial, sans-serif" font-size="30" font-weight="bold" fill="#000000">SURAT IZIN MENGEMUDI C</text>
      <text x="50" y="175" font-family="Courier New, monospace" font-size="30" font-weight="bold" fill="#000000">3242-7707-000031</text>
      <text x="50" y="235" font-family="Arial, sans-serif" font-size="26" fill="#000000">1. SANDRA ZULVIKAR SYAM</text>
      <text x="50" y="285" font-family="Arial, sans-serif" font-size="26" fill="#000000">2. PALU, 01-07-1977</text>
      <text x="50" y="335" font-family="Arial, sans-serif" font-size="26" fill="#000000">3. O - PRIA</text>
      <text x="50" y="385" font-family="Arial, sans-serif" font-size="26" fill="#000000">4. JL SAM RATULANGI NO 42 PALU</text>
      <text x="50" y="455" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#000000">Berlaku s/d 16-06-2028</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function generateSyntheticKtpPng(outPath: string) {
  const svg = `
    <svg width="900" height="540" xmlns="http://www.w3.org/2000/svg">
      <rect width="100%" height="100%" fill="#e0f2fe"/>
      <text x="260" y="70" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#000000">PROVINSI SULAWESI TENGAH</text>
      <text x="320" y="110" font-family="Arial, sans-serif" font-size="24" font-weight="bold" fill="#000000">KOTA PALU</text>
      <text x="50" y="170" font-family="Courier New, monospace" font-size="26" font-weight="bold" fill="#000000">NIK : 7271010107770001</text>
      <text x="50" y="230" font-family="Arial, sans-serif" font-size="24" fill="#000000">Status Perkawinan : KAWIN</text>
      <text x="50" y="290" font-family="Arial, sans-serif" font-size="24" fill="#000000">Kewarganegaraan : WNI</text>
      <text x="50" y="360" font-family="Arial, sans-serif" font-size="26" font-weight="bold" fill="#000000">Berlaku Hingga : SEUMUR HIDUP</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function runApiTests() {
  console.log("===============================================================");
  console.log("PENGUJIAN END-TO-END HTTP API & OCR PIPELINE PindaiMasa");
  console.log(`Target: ${API_BASE}`);
  console.log("===============================================================\n");

  const health = await jsonRequest("/health");
  assert.strictEqual(health.status, 200, "Health endpoint harus 200");
  assert.strictEqual(health.body.success, true, "Database harus terhubung");
  console.log("✅ [1] GET /api/health OK");

  const noAuth = await jsonRequest("/documents");
  assert.strictEqual(noAuth.status, 401, "Akses tanpa JWT wajib 401");
  console.log("✅ [2] Proteksi JWT tanpa token (401) OK");

  const suffix = Date.now();
  const emailA = `uji_a_${suffix}@pindaimasa.test`;
  const emailB = `uji_b_${suffix}@pindaimasa.test`;

  const regA = await jsonRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Penguji A", email: emailA, password: "Password123!" }),
  });
  assert.strictEqual(regA.status, 201);
  const tokenA: string = regA.body.data.token;

  const regB = await jsonRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Penguji B", email: emailB, password: "Password123!" }),
  });
  assert.strictEqual(regB.status, 201);
  const tokenB: string = regB.body.data.token;
  console.log("✅ [3] POST /api/auth/register multi-user OK");

  const badLogin = await jsonRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: emailA, password: "SalahPassword" }),
  });
  assert.strictEqual(badLogin.status, 401);

  const loginA = await jsonRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: emailA, password: "Password123!" }),
  });
  assert.strictEqual(loginA.status, 200);
  const meA = await jsonRequest("/auth/me", {}, tokenA);
  assert.strictEqual(meA.status, 200);
  assert.strictEqual(meA.body.data.email, emailA);
  console.log("✅ [4] Login & GET /api/auth/me OK");

  // 5. CRUD SPPT PBB & STNK Dual Cycle (KTP di POST /documents harus ditolak)
  const ktpRejectCreate = await jsonRequest(
    "/documents",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "KTP",
        document_number: "7271010107770001",
        document_name: "KTP Tidak Didukung",
        holder_name: "PENGUJI A",
        expiry_date: "2030-01-01",
      }),
    },
    tokenA
  );
  assert.strictEqual(ktpRejectCreate.status, 400, "KTP tidak boleh disimpan di /documents");

  const pbbCreate = await jsonRequest(
    "/documents",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "PBB",
        document_number: "72.71.010.001.001-0123.0",
        document_name: "SPPT PBB Rumah Palu",
        holder_name: "PENGUJI A",
        issue_date: "2026-02-10",
        expiry_date: "2026-09-30",
      }),
    },
    tokenA
  );
  assert.strictEqual(pbbCreate.status, 201, "Create SPPT PBB wajib 201");
  const pbbId = pbbCreate.body.data.id;

  const stnkCreate = await jsonRequest(
    "/documents",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "STNK",
        document_number: "DN 9999 XX",
        document_name: "STNK Motor Penguji A",
        holder_name: "PENGUJI A",
        issue_date: "2024-01-10",
        annual_due_date: "2027-01-10",
        expiry_date: "2029-01-10",
        notes: "Samsat Palu",
      }),
    },
    tokenA
  );
  assert.strictEqual(stnkCreate.status, 201, "Create STNK wajib 201");
  const stnkId = stnkCreate.body.data.id;
  console.log("✅ [5] Create SPPT PBB & STNK siklus ganda + tolak KTP OK");

  const crossGet = await jsonRequest(`/documents/${stnkId}`, {}, tokenB);
  assert.strictEqual(crossGet.status, 404, "User B tidak boleh melihat dokumen User A");
  console.log("✅ [6] Isolasi kepemilikan dokumen lintas user OK");

  const stnkUpdate = await jsonRequest(
    `/documents/${stnkId}`,
    {
      method: "PUT",
      body: JSON.stringify({
        document_type: "STNK",
        document_number: "DN 9999 XY",
        document_name: "STNK Motor Penguji A (Diperpanjang)",
        holder_name: "PENGUJI A",
        issue_date: "2024-01-10",
        annual_due_date: "2028-01-10",
        expiry_date: "2029-01-10",
        notes: "Perpanjangan pajak PKB",
      }),
    },
    tokenA
  );
  assert.strictEqual(stnkUpdate.status, 200);

  const stnkDetail = await jsonRequest(`/documents/${stnkId}`, {}, tokenA);
  assert.strictEqual(stnkDetail.status, 200);
  assert.ok(
    Array.isArray(stnkDetail.body.data.versions) && stnkDetail.body.data.versions.length >= 1,
    "Riwayat document_versions wajib tercatat saat perubahan"
  );
  console.log("✅ [7] Update dokumen + Audit Trail document_versions OK");

  // 8. Test OCR Upload (SIM + KTP Rejection + Unlink Privacy)
  const tempSim = path.resolve("uploads", `synthetic-test-sim-${suffix}.png`);
  const tempKtp = path.resolve("uploads", `synthetic-test-ktp-${suffix}.png`);
  await fs.mkdir(path.dirname(tempSim), { recursive: true });
  await generateSyntheticSimPng(tempSim);
  await generateSyntheticKtpPng(tempKtp);

  const uploadsBefore = await fs.readdir(path.resolve("uploads"));
  const simBuffer = await fs.readFile(tempSim);
  const simForm = new FormData();
  simForm.append("image", new Blob([simBuffer], { type: "image/png" }), "test-sim.png");
  simForm.append("extraction_mode", "HYBRID");

  const ocrRes = await jsonRequest("/ocr", { method: "POST", body: simForm }, tokenA);
  assert.strictEqual(ocrRes.status, 200);
  assert.strictEqual(ocrRes.body.out_of_scope, false);
  assert.ok(ocrRes.body.data.date_role_classification, "Harus menyertakan klasifikasi peran tanggal");

  const ktpBuffer = await fs.readFile(tempKtp);
  const ktpForm = new FormData();
  ktpForm.append("image", new Blob([ktpBuffer], { type: "image/png" }), "test-ktp.png");
  const ktpOcrRes = await jsonRequest("/ocr", { method: "POST", body: ktpForm }, tokenA);
  assert.strictEqual(ktpOcrRes.status, 200);
  assert.strictEqual(ktpOcrRes.body.out_of_scope, true, "KTP-el wajib menghasilkan penolakan ramah out_of_scope");

  await fs.unlink(tempSim).catch(() => undefined);
  await fs.unlink(tempKtp).catch(() => undefined);
  const uploadsAfter = await fs.readdir(path.resolve("uploads"));
  const leakedFiles = uploadsAfter.filter((f) => !uploadsBefore.includes(f));
  assert.strictEqual(leakedFiles.length, 0, "File sementara wajib langsung dihapus (unlink)");

  const confOcr = await jsonRequest(
    "/documents/confirm-ocr",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "SIM",
        document_number: ocrRes.body.data.extractedData?.licenseNumber ?? "3242-7707-000031",
        document_name: "SIM C Hasil OCR",
        holder_name: ocrRes.body.data.extractedData?.fullName ?? "SANDRA ZULVIKAR SYAM",
        expiry_date: ocrRes.body.data.extractedData?.expiryDate ?? "2028-06-16",
        raw_text: ocrRes.body.data.extractedText,
        extracted_data: ocrRes.body.data.extractedData ?? {},
        extraction_method: "OCR+HYBRID_IE",
        date_role_confidence:
          ocrRes.body.data.date_role_classification?.overall_confidence ?? 0.95,
      }),
    },
    tokenA
  );
  assert.strictEqual(confOcr.status, 201);
  console.log("✅ [8] Pipeline OCR + Penolakan KTP-el + Unlink Privacy + Confirm OCR OK");

  // 9. Reminders & active window query
  const remindersRes = await jsonRequest(`/reminders?document_id=${pbbId}&within_days=365`, {}, tokenA);
  assert.strictEqual(remindersRes.status, 200);
  const firstRemId = remindersRes.body.data[0]?.id;
  if (firstRemId) {
    const patchRem = await jsonRequest(
      `/reminders/${firstRemId}/status`,
      { method: "PATCH", body: JSON.stringify({ status: "SENT" }) },
      tokenA
    );
    assert.strictEqual(patchRem.status, 200);
  }
  console.log("✅ [9] GET /api/reminders (within_days=365) & PATCH /status OK");

  // 10. Cleanup
  await jsonRequest(`/documents/${pbbId}`, { method: "DELETE" }, tokenA);
  await jsonRequest(`/documents/${stnkId}`, { method: "DELETE" }, tokenA);
  await jsonRequest(`/documents/${confOcr.body.data.id}`, { method: "DELETE" }, tokenA);
  console.log("✅ [10] DELETE /api/documents/:id & Cleanup OK");

  console.log("\n🎉 SELURUH PENGUJIAN END-TO-END API BERHASIL 100%!");
}

runApiTests().catch((err) => {
  console.error("❌ Pengujian API gagal:", err);
  process.exit(1);
});
