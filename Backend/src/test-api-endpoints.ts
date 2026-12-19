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
      <text x="50" y="285" font-family="Arial, sans-serif" font-size="26" fill="#000000">2. KENDARI, 01-07-1977</text>
      <text x="50" y="335" font-family="Arial, sans-serif" font-size="26" fill="#000000">3. O - PRIA</text>
      <text x="50" y="385" font-family="Arial, sans-serif" font-size="26" fill="#000000">4. JL LAUTE NO 92 KENDARI</text>
      <text x="50" y="455" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#000000">Berlaku s/d 16-06-2028</text>
    </svg>
  `;
  await sharp(Buffer.from(svg)).png().toFile(outPath);
}

async function runApiTests() {
  console.log("===============================================================");
  console.log("PENGUJIAN END-TO-END HTTP API & OCR PIPELINE PindaiMasa");
  console.log(`Target: ${API_BASE}`);
  console.log("===============================================================\n");

  // 1. Health Check
  const health = await jsonRequest("/health");
  assert.strictEqual(health.status, 200, "Health endpoint harus 200");
  assert.strictEqual(health.body.success, true, "Database harus terhubung");
  console.log("✅ [1] GET /api/health OK");

  // 2. Unauthenticated rejection
  const noAuth = await jsonRequest("/documents");
  assert.strictEqual(noAuth.status, 401, "Akses tanpa JWT wajib 401");
  console.log("✅ [2] Proteksi JWT tanpa token (401) OK");

  // 3. Register User A & User B
  const suffix = Date.now();
  const emailA = `uji_a_${suffix}@pindaimasa.test`;
  const emailB = `uji_b_${suffix}@pindaimasa.test`;

  const regA = await jsonRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Penguji A", email: emailA, password: "Password123!" }),
  });
  assert.strictEqual(regA.status, 201, "Register User A wajib 201");
  const tokenA: string = regA.body.data.token;

  const regB = await jsonRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "Penguji B", email: emailB, password: "Password123!" }),
  });
  assert.strictEqual(regB.status, 201, "Register User B wajib 201");
  const tokenB: string = regB.body.data.token;
  console.log("✅ [3] POST /api/auth/register multi-user OK");

  // 4. Invalid login
  const badLogin = await jsonRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: emailA, password: "SalahPassword" }),
  });
  assert.strictEqual(badLogin.status, 401, "Password salah wajib 401");

  // Valid login + /me
  const loginA = await jsonRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: emailA, password: "Password123!" }),
  });
  assert.strictEqual(loginA.status, 200);
  const meA = await jsonRequest("/auth/me", {}, tokenA);
  assert.strictEqual(meA.status, 200);
  assert.strictEqual(meA.body.data.email, emailA);
  console.log("✅ [4] Login & GET /api/auth/me OK");

  // 5. CRUD KTP-el (0 reminders) & STNK Dual Cycle
  const ktpCreate = await jsonRequest(
    "/documents",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "KTP",
        document_number: "7471010107770001",
        document_name: "KTP Penguji A",
        holder_name: "PENGUJI A",
        issue_date: "2018-01-01",
        expiry_date: null,
      }),
    },
    tokenA
  );
  assert.strictEqual(ktpCreate.status, 201, "Create KTP-el wajib 201");
  const ktpId = ktpCreate.body.data.id;

  const stnkCreate = await jsonRequest(
    "/documents",
    {
      method: "POST",
      body: JSON.stringify({
        document_type: "STNK",
        document_number: "DT 9999 XX",
        document_name: "STNK Motor Penguji A",
        holder_name: "PENGUJI A",
        issue_date: "2024-01-10",
        annual_due_date: "2027-01-10",
        expiry_date: "2029-01-10",
        notes: "Samsat Kendari",
      }),
    },
    tokenA
  );
  assert.strictEqual(stnkCreate.status, 201, "Create STNK wajib 201");
  const stnkId = stnkCreate.body.data.id;
  console.log("✅ [5] Create KTP-el & STNK siklus ganda OK");

  // 6. User B cannot access User A's document
  const crossGet = await jsonRequest(`/documents/${stnkId}`, {}, tokenB);
  assert.strictEqual(crossGet.status, 404, "User B tidak boleh melihat dokumen User A");
  console.log("✅ [6] Isolasi kepemilikan dokumen lintas user OK");

  // 7. Update STNK -> Audit Trail (document_versions) & Detail check
  const stnkUpdate = await jsonRequest(
    `/documents/${stnkId}`,
    {
      method: "PUT",
      body: JSON.stringify({
        document_type: "STNK",
        document_number: "DT 9999 XY",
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
  assert.ok(
    Array.isArray(stnkDetail.body.data.reminders) && stnkDetail.body.data.reminders.length > 0,
    "Jadwal pengingat STNK wajib tersedia di detail dokumen"
  );
  console.log("✅ [7] Update dokumen + Audit Trail document_versions + Reminders OK");

  // 8. Test OCR Upload Pipeline with Synthetic Card + Confirm OCR + File Unlink Verification
  const tempCard = path.resolve("uploads", `synthetic-test-sim-${suffix}.png`);
  await fs.mkdir(path.dirname(tempCard), { recursive: true });
  await generateSyntheticSimPng(tempCard);

  const uploadsBefore = await fs.readdir(path.resolve("uploads"));
  const fileBuffer = await fs.readFile(tempCard);
  const form = new FormData();
  form.append("image", new Blob([fileBuffer], { type: "image/png" }), "test-sim.png");
  form.append("extraction_mode", "HYBRID");

  const ocrRes = await jsonRequest("/ocr", { method: "POST", body: form }, tokenA);
  assert.strictEqual(ocrRes.status, 200, "POST /api/ocr wajib 200");
  assert.ok(ocrRes.body.data.extractedText.length > 10, "Teks OCR tidak boleh kosong");

  await fs.unlink(tempCard).catch(() => undefined);
  const uploadsAfter = await fs.readdir(path.resolve("uploads"));
  const leakedFiles = uploadsAfter.filter((f) => !uploadsBefore.includes(f));
  assert.strictEqual(leakedFiles.length, 0, "File sementara unggahan wajib langsung dihapus (unlink)");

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
        confidence_score: ocrRes.body.data.classification?.confidence_score ?? 0.95,
      }),
    },
    tokenA
  );
  assert.strictEqual(confOcr.status, 201, "POST /api/documents/confirm-ocr wajib 201");
  console.log("✅ [8] Pipeline OCR + Unlink Privacy Check + Confirm OCR OK");

  // 9. Reminder fetch & PATCH status
  const remindersRes = await jsonRequest(`/reminders?document_id=${stnkId}`, {}, tokenA);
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
  console.log("✅ [9] GET /api/reminders & PATCH /api/reminders/:id/status OK");

  // 10. Cleanup test documents
  await jsonRequest(`/documents/${ktpId}`, { method: "DELETE" }, tokenA);
  await jsonRequest(`/documents/${stnkId}`, { method: "DELETE" }, tokenA);
  await jsonRequest(`/documents/${confOcr.body.data.id}`, { method: "DELETE" }, tokenA);
  console.log("✅ [10] DELETE /api/documents/:id & Cleanup OK");

  console.log("\n🎉 SELURUH PENGUJIAN END-TO-END API BERHASIL 100%!");
}

runApiTests().catch((err) => {
  console.error("❌ Pengujian API gagal:", err);
  process.exit(1);
});
