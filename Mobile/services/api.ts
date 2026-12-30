import { File as ExpoFile } from "expo-file-system";
import { Platform } from "react-native";
import type {
  DocumentCategory,
  DocumentRecord,
  DocumentVersionRecord,
  ExtractionMode,
  OcrScanPayload,
  ReminderRecord,
  ReminderStatus,
  ReminderType,
  UserProfile,
} from "@/types/document";
import { getReminderLabel } from "@/utils/documents";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

type BackendDocumentRow = {
  id: number | string;
  user_id?: number;
  document_type: DocumentCategory;
  document_number: string | null;
  document_name: string;
  holder_name: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  annual_due_date: string | null;
  notes: string | null;
  status?: string;
  versions?: DocumentVersionRecord[];
  reminders?: BackendReminderRow[];
};

type BackendReminderRow = {
  id: number | string;
  document_id: number | string;
  document_name?: string;
  document_type?: DocumentCategory;
  expiry_date?: string | null;
  annual_due_date?: string | null;
  reminder_date: string;
  reminder_type: ReminderType;
  status: ReminderStatus;
};

function normalizeDateField(val: unknown): string | undefined {
  if (!val) return undefined;
  const s = String(val).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
}

function parseNotesMetadata(
  notes: string | null | undefined,
  category: DocumentCategory
): Record<string, string> {
  const fields: Record<string, string> = {};
  if (!notes) return fields;

  const lines = notes.split("\n");
  for (const line of lines) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (val && key.length <= 28) {
        fields[key] = val;
      }
    }
  }

  if (Object.keys(fields).length === 0 && notes.trim()) {
    fields[category === "STNK" ? "Catatan Kendaraan" : "Catatan"] = notes.trim();
  }
  return fields;
}

export function mapBackendDocument(row: BackendDocumentRow): DocumentRecord {
  const category = row.document_type;
  const number = row.document_number ?? "";
  const owner = row.holder_name ?? "";
  const issuedAt = normalizeDateField(row.issue_date);
  const expiryIso = normalizeDateField(row.expiry_date);
  const annualIso = normalizeDateField(row.annual_due_date);

  const parsedFields = parseNotesMetadata(row.notes, category);
  const baseFields: Record<string, string> = {};

  if (category === "PBB") {
    baseFields["NOP"] = number;
    baseFields["Wajib Pajak"] = owner;
  } else if (category === "SIM") {
    baseFields["Nomor SIM"] = number;
    baseFields["Nama"] = owner;
  } else {
    baseFields["Nomor polisi"] = number;
    baseFields["Nama pemilik"] = owner;
  }

  const reminders: ReminderRecord[] | undefined = row.reminders?.map((r) =>
    mapBackendReminder({
      ...r,
      document_name: r.document_name ?? row.document_name,
      document_type: r.document_type ?? category,
      expiry_date: r.expiry_date ?? expiryIso ?? null,
      annual_due_date: r.annual_due_date ?? annualIso ?? null,
    })
  );

  return {
    id: String(row.id),
    category,
    title: row.document_name,
    owner,
    number,
    issuedAt,
    ...(category === "SIM" || category === "PBB" ? { expiresAt: expiryIso } : {}),
    ...(category === "STNK"
      ? { annualTaxDue: annualIso, fiveYearDue: expiryIso }
      : {}),
    notes: row.notes ?? undefined,
    fields: {
      ...baseFields,
      ...parsedFields,
    },
    versions: row.versions ?? [],
    reminders,
  };
}

export function mapBackendReminder(row: BackendReminderRow): ReminderRecord {
  const remDate = normalizeDateField(row.reminder_date) ?? "";
  const dueDate =
    row.reminder_type === "ANNUAL_DUE"
      ? normalizeDateField(row.annual_due_date) ?? remDate
      : normalizeDateField(row.expiry_date) ?? remDate;

  const targetDiff = dueDate
    ? Math.round(
        (new Date(`${dueDate}T00:00:00`).getTime() -
          new Date(`${remDate}T00:00:00`).getTime()) /
          86_400_000
      )
    : undefined;

  return {
    id: String(row.id),
    documentId: String(row.document_id),
    category: row.document_type ?? "SIM",
    documentTitle: row.document_name ?? `Dokumen #${row.document_id}`,
    kind: getReminderLabel(row.reminder_type, targetDiff),
    reminderType: row.reminder_type,
    dueDate,
    reminderDate: remDate,
    status: row.status,
  };
}

async function requestJson<T>(
  baseUrl: string,
  endpoint: string,
  options: RequestInit = {},
  token?: string | null,
  timeoutMs = 10_000
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const response = await fetch(`${baseUrl}${endpoint}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.success === false) {
      throw new ApiError(
        payload?.message || `Permintaan gagal (${response.status}).`,
        response.status
      );
    }

    return payload as T;
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new ApiError(
        "Koneksi ke server timeout. Pastikan backend berjalan di jaringan yang sama.",
        408
      );
    }
    const rawMsg =
      err instanceof Error ? err.message : "Tidak dapat menghubungi server backend.";
    if (
      /NoRouteToHost|ConnectException|Network request failed|Failed to fetch|ECONNREFUSED|unreachable/i.test(
        rawMsg
      )
    ) {
      throw new ApiError(
        `Tidak dapat terhubung ke server (${baseUrl}). Pastikan Backend aktif (npm run dev), komputer & HP di Wi-Fi yang sama, atau gunakan Mode Demo Lokal.`,
        0
      );
    }
    throw new ApiError(rawMsg, 0);
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBackendHealth(baseUrl: string): Promise<boolean> {
  try {
    const res = await requestJson<{ success: boolean }>(
      baseUrl,
      "/health",
      { method: "GET" },
      null,
      4000
    );
    return Boolean(res.success);
  } catch {
    return false;
  }
}

export async function loginApi(
  baseUrl: string,
  email: string,
  password: string
): Promise<{ user: UserProfile; token: string }> {
  const res = await requestJson<{
    success: boolean;
    data: { user: UserProfile; token: string };
  }>(baseUrl, "/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: email.trim(), password }),
  });
  return res.data;
}

export async function registerApi(
  baseUrl: string,
  name: string,
  email: string,
  password: string
): Promise<{ user: UserProfile; token: string }> {
  const res = await requestJson<{
    success: boolean;
    data: { user: UserProfile; token: string };
  }>(baseUrl, "/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
  });
  return res.data;
}

export async function getMeApi(
  baseUrl: string,
  token: string
): Promise<UserProfile> {
  const res = await requestJson<{ success: boolean; data: UserProfile }>(
    baseUrl,
    "/auth/me",
    { method: "GET" },
    token
  );
  return res.data;
}

export async function fetchDocumentsApi(
  baseUrl: string,
  token: string
): Promise<DocumentRecord[]> {
  const res = await requestJson<{ success: boolean; data: BackendDocumentRow[] }>(
    baseUrl,
    "/documents",
    { method: "GET" },
    token
  );
  return (res.data ?? []).map(mapBackendDocument);
}

export async function fetchDocumentDetailApi(
  baseUrl: string,
  token: string,
  id: string
): Promise<DocumentRecord> {
  const res = await requestJson<{ success: boolean; data: BackendDocumentRow }>(
    baseUrl,
    `/documents/${encodeURIComponent(id)}`,
    { method: "GET" },
    token
  );
  return mapBackendDocument(res.data);
}

export type DocumentMutationPayload = {
  document_type: DocumentCategory;
  document_number: string | null;
  document_name: string;
  holder_name: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  annual_due_date: string | null;
  notes: string | null;
};

export async function createDocumentApi(
  baseUrl: string,
  token: string,
  payload: DocumentMutationPayload
): Promise<DocumentRecord> {
  const res = await requestJson<{ success: boolean; data: BackendDocumentRow }>(
    baseUrl,
    "/documents",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    token
  );
  return mapBackendDocument(res.data);
}

export async function confirmOcrDocumentApi(
  baseUrl: string,
  token: string,
  payload: DocumentMutationPayload & {
    holder_name: string;
    raw_text: string;
    extracted_data: Record<string, unknown>;
    extraction_method?: string;
    date_role_confidence?: number | null;
    confidence_score?: number | null;
  }
): Promise<DocumentRecord> {
  const res = await requestJson<{ success: boolean; data: BackendDocumentRow }>(
    baseUrl,
    "/documents/confirm-ocr",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
    token
  );
  return mapBackendDocument(res.data);
}

export async function updateDocumentApi(
  baseUrl: string,
  token: string,
  id: string,
  payload: DocumentMutationPayload
): Promise<DocumentRecord> {
  const res = await requestJson<{ success: boolean; data: BackendDocumentRow }>(
    baseUrl,
    `/documents/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    },
    token
  );
  return mapBackendDocument(res.data);
}

export async function deleteDocumentApi(
  baseUrl: string,
  token: string,
  id: string
): Promise<void> {
  await requestJson<{ success: boolean }>(
    baseUrl,
    `/documents/${encodeURIComponent(id)}`,
    { method: "DELETE" },
    token
  );
}

export async function fetchRemindersApi(
  baseUrl: string,
  token: string
): Promise<ReminderRecord[]> {
  const res = await requestJson<{ success: boolean; data: BackendReminderRow[] }>(
    baseUrl,
    "/reminders",
    { method: "GET" },
    token
  );
  return (res.data ?? []).map(mapBackendReminder);
}

export async function updateReminderStatusApi(
  baseUrl: string,
  token: string,
  id: string,
  status: ReminderStatus
): Promise<void> {
  await requestJson<{ success: boolean }>(
    baseUrl,
    `/reminders/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ status }),
    },
    token
  );
}

export async function markDueRemindersApi(
  baseUrl: string,
  token: string
): Promise<number> {
  const res = await requestJson<{
    success: boolean;
    data?: { updatedCount?: number };
  }>(baseUrl, "/reminders/mark-due", { method: "POST" }, token);
  return res.data?.updatedCount ?? 0;
}

export async function scanOcrApi(
  baseUrl: string,
  token: string,
  params: {
    imageUri: string;
    fileName?: string;
    mimeType?: string;
    webFile?: File | null;
    documentType?: DocumentCategory | "AUTO";
    extractionMode?: ExtractionMode;
  }
): Promise<OcrScanPayload> {
  const formData = new FormData();
  const rawName = params.fileName || `scan-${Date.now()}.jpg`;
  const safeName = /\.(jpe?g|png|webp)$/i.test(rawName)
    ? rawName
    : `${rawName}.jpg`;
  const safeMime = params.mimeType || "image/jpeg";

  if (Platform.OS === "web") {
    if (params.webFile) {
      formData.append("image", params.webFile, safeName);
    } else {
      const blobResp = await fetch(params.imageUri);
      const blob = await blobResp.blob();
      formData.append("image", blob, safeName);
    }
  } else {
    const nativeBytes = await new ExpoFile(params.imageUri).bytes();
    formData.append("image", {
      name: safeName,
      type: safeMime,
      bytes: async () => nativeBytes,
    } as unknown as Blob);
  }

  if (params.documentType && params.documentType !== "AUTO") {
    formData.append("document_type", params.documentType);
  }
  if (params.extractionMode) {
    formData.append("extraction_mode", params.extractionMode);
  }

  const res = await requestJson<{
    success: boolean;
    out_of_scope?: boolean;
    message?: string;
    data: OcrScanPayload;
  }>(
    baseUrl,
    "/ocr",
    {
      method: "POST",
      body: formData,
    },
    token,
    60_000
  );

  return {
    ...res.data,
    out_of_scope: Boolean(res.out_of_scope || res.data?.out_of_scope),
    rejection_message: res.message,
  };
}
